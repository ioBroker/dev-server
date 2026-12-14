import { describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { createUiBuildDoneDetector, getUiCapabilities } from '../../dist/commands/RunCommandBase.js';

describe('admin UI', () => {
    describe('getUiCapabilities', () => {
        it('detects a React/HTML config and tab (create-adapter React template)', () => {
            assert.deepEqual(getUiCapabilities({ config: 'materialize', tab: 'materialize' }, false), {
                configType: 'html',
                tabType: 'html',
            });
        });

        it('detects jsonConfig with an HTML tab', () => {
            assert.deepEqual(getUiCapabilities({ config: 'json', tab: 'html' }, true), {
                configType: 'json',
                tabType: 'html',
            });
        });

        it('detects jsonConfig with a JSON tab', () => {
            assert.deepEqual(getUiCapabilities({ config: 'json', tab: 'json' }, true), {
                configType: 'json',
                tabType: 'json',
            });
        });

        it('falls back to the jsonConfig file without adminUI', () => {
            assert.deepEqual(getUiCapabilities(undefined, true), { configType: 'json', tabType: 'none' });
            assert.deepEqual(getUiCapabilities(undefined, false), { configType: 'none', tabType: 'none' });
        });

        it('keeps the jsonConfig file when adminUI has no config', () => {
            assert.deepEqual(getUiCapabilities({ tab: 'html' }, true), { configType: 'json', tabType: 'html' });
        });
    });

    describe('createUiBuildDoneDetector', () => {
        it('waits for "built in" with vite, not for "watching for file changes"', () => {
            const isDone = createUiBuildDoneDetector();
            assert.equal(isDone('> vite build --watch --mode watch'), false);
            assert.equal(
                isDone('\x1B[36mvite v8.4.2 \x1B[32mbuilding client environment for watch...\x1B[36m\x1B[39m'),
                false,
            );
            assert.equal(isDone('watching for file changes...'), false);
            assert.equal(isDone('build started...\ntransforming...'), false);
            assert.equal(isDone('\x1B[32m✓ 1708 modules transformed.\x1B[39m'), false);
            assert.equal(isDone('\x1B[32mbuilt in 4505ms.\x1B[39m'), true);
        });

        it('detects "watching for file changes" in the same output as the vite version', () => {
            const isDone = createUiBuildDoneDetector();
            assert.equal(isDone('vite v5.4.0 building for watch...\nwatching for file changes...'), false);
            assert.equal(isDone('✓ built in 2.10s'), true);
        });

        it('accepts the "watching" line of other tools', () => {
            assert.equal(createUiBuildDoneDetector()('[watch] build finished, watching for changes...'), true);
            assert.equal(createUiBuildDoneDetector()('Watching files for changes'), true);
            assert.equal(createUiBuildDoneDetector()('✨ Built in 1.23s'), true);
            assert.equal(createUiBuildDoneDetector()('Done in 3.21s.'), true);
        });
    });
});
