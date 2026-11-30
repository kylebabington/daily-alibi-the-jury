import { readFile } from 'node:fs/promises';

const PNG_SIGNATURE = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

export type PngDimensions = {
    width: number;
    height: number;
    byteLength: number;
};

export function readPngDimensionsFromBuffer(
    buffer: Buffer
): PngDimensions {
    if (buffer.byteLength < 24) {
        throw new Error(
            'PNG file is too small to contain an IHDR chunk.'
        );
    }

    if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
        throw new Error('File is missing a valid PNG signature.');
    }

    const chunkType = buffer.subarray(12, 16).toString('ascii');

    if (chunkType !== 'IHDR') {
        throw new Error(
            `Expected IHDR chunk, found ${chunkType || 'unknown'}.`
        );
    }

    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);

    if (width === 0 || height === 0) {
        throw new Error(
            `Invalid PNG dimensions: ${width}x${height}.`
        );
    }

    return {
        width,
        height,
        byteLength: buffer.byteLength,
    };
}

export async function readPngDimensions(
    filePath: string
): Promise<PngDimensions> {
    const buffer = await readFile(filePath);
    return readPngDimensionsFromBuffer(buffer);
}
