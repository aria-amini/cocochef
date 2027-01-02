// Copies uploaded photos between places that hold them, for the scripts that
// run as plain Node.
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
	BucketAlreadyOwnedByYou,
	CreateBucketCommand,
	DeleteObjectCommand,
	GetObjectCommand,
	paginateListObjectsV2,
	PutObjectCommand,
	S3Client,
} from '@aws-sdk/client-s3'

type Photo = { body: Uint8Array; type: string }

// All a copy may do to the place it copies from.
type Source = {
	list: () => Promise<string[]>
	read: (key: string) => Promise<Photo>
}

type Destination = {
	list: () => Promise<string[]>
	write: (key: string, photo: Photo) => Promise<void>
}

export function bucket(env: Record<string, string | undefined>) {
	const Bucket = env.AWS_S3_BUCKET_NAME

	const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL } = env

	if (
		!Bucket ||
		!AWS_ENDPOINT_URL ||
		!AWS_ACCESS_KEY_ID ||
		!AWS_SECRET_ACCESS_KEY
	)
		throw new Error('The photo storage is not configured.')

	const client = new S3Client({
		region: env.AWS_REGION ?? env.AWS_DEFAULT_REGION ?? 'us-east-1',
		endpoint: AWS_ENDPOINT_URL,
		credentials: {
			accessKeyId: AWS_ACCESS_KEY_ID,
			secretAccessKey: AWS_SECRET_ACCESS_KEY,
		},
		forcePathStyle: true,
	})

	return {
		async create() {
			try {
				await client.send(new CreateBucketCommand({ Bucket }))
			} catch (error) {
				if (!(error instanceof BucketAlreadyOwnedByYou)) throw error
			}
		},
		async list() {
			const keys: string[] = []

			for await (const page of paginateListObjectsV2({ client }, { Bucket }))
				for (const { Key } of page.Contents ?? []) if (Key) keys.push(Key)

			return keys
		},
		async read(key: string) {
			const { Body, ContentType } = await client.send(
				new GetObjectCommand({ Bucket, Key: key }),
			)

			if (!Body) throw new Error('A photo came back empty.')

			return {
				body: await Body.transformToByteArray(),
				type: ContentType ?? 'application/octet-stream',
			}
		},
		async write(key: string, { body, type }: Photo) {
			await client.send(
				new PutObjectCommand({
					Bucket,
					Key: key,
					Body: body,
					ContentType: type,
				}),
			)
		},
		async remove(key: string) {
			await client.send(new DeleteObjectCommand({ Bucket, Key: key }))
		},
	}
}

// Each file is named for its photo's key and type, which a bucket keeps and a
// folder can't. Encoding leaves no space in either.
export function folder(path: string) {
	const names = async () => {
		await mkdir(path, { recursive: true, mode: 0o700 })

		return (await readdir(path)).filter((name) => name.includes(' '))
	}

	return {
		list: async () =>
			(await names()).map((name) => decodeURIComponent(name.split(' ')[0]!)),
		async read(key: string) {
			const name = (await names()).find((each) =>
				each.startsWith(`${encodeURIComponent(key)} `),
			)

			if (!name) throw new Error('A photo is missing from the folder.')

			return {
				body: await readFile(join(path, name)),
				type: decodeURIComponent(name.split(' ')[1]!),
			}
		},
		async write(key: string, { body, type }: Photo) {
			const partial = join(path, `partial.${process.pid}`)

			await writeFile(partial, body, { mode: 0o600 })
			await rename(
				partial,
				join(path, `${encodeURIComponent(key)} ${encodeURIComponent(type)}`),
			)
		},
	}
}

// Brings over the photos the destination doesn't have. An upload is never
// written twice, so one it has is the same. Returns how many it copied.
export async function copyMissing(
	from: Source,
	to: Destination,
	wanted: (key: string) => boolean = () => true,
) {
	const there = new Set(await to.list())

	const missing = (await from.list()).filter(
		(key) => wanted(key) && !there.has(key),
	)

	for (const key of missing) await to.write(key, await from.read(key))

	return missing.length
}
