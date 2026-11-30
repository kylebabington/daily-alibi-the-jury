import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    buildScreenshotDirectory,
    buildScreenshotFilename,
    buildScreenshotPath,
} from './config.ts';

import {
    readPngDimensionsFromBuffer,
} from './png.ts';

test('builds screenshot directories and filenames', () => {
    assert.equal(
        buildScreenshotDirectory('case-004', 'mobile'),
        'artifacts/screenshots/case-004/mobile'
    );

    assert.equal(
        buildScreenshotFilename('introduction', 'full-page'),
        '01-introduction.png'
    );

    assert.equal(
        buildScreenshotFilename('introduction', 'viewport'),
        '01-introduction-viewport.png'
    );

    assert.equal(
        buildScreenshotPath(
            'case-004',
            'mobile',
            'introduction',
            'full-page'
        ),
        'artifacts/screenshots/case-004/mobile/01-introduction.png'
    );

    assert.equal(
        buildScreenshotPath(
            'case-004',
            'desktop',
            'introduction',
            'viewport'
        ),
        'artifacts/screenshots/case-004/desktop/01-introduction-viewport.png'
    );
});

test('reads PNG signature and IHDR dimensions', () => {
    const buffer = Buffer.alloc(33);

    buffer[0] = 0x89;
    buffer[1] = 0x50;
    buffer[2] = 0x4e;
    buffer[3] = 0x47;
    buffer[4] = 0x0d;
    buffer[5] = 0x0a;
    buffer[6] = 0x1a;
    buffer[7] = 0x0a;
    buffer.writeUInt32BE(13, 8);
    buffer.write('IHDR', 12, 'ascii');
    buffer.writeUInt32BE(390, 16);
    buffer.writeUInt32BE(844, 20);

    const dimensions = readPngDimensionsFromBuffer(buffer);

    assert.equal(dimensions.width, 390);
    assert.equal(dimensions.height, 844);
    assert.equal(dimensions.byteLength, 33);
});

test('rejects invalid PNG signatures', () => {
    assert.throws(
        () => readPngDimensionsFromBuffer(Buffer.alloc(24)),
        /PNG signature/
    );
});
