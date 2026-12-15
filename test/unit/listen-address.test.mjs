import { describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { getServerUrls, isLoopbackAddress } from '../../dist/commands/utils.js';

const interfaces = {
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    eth0: [
        { address: '192.168.1.20', family: 'IPv4', internal: false },
        { address: 'fe80::1', family: 'IPv6', internal: false },
    ],
    wlan0: [{ address: '10.0.0.5', family: 'IPv4', internal: false }],
};

describe('listen address of the admin UI', () => {
    describe('isLoopbackAddress', () => {
        it('detects the addresses that can only be reached from this computer', () => {
            for (const address of ['127.0.0.1', '127.0.1.1', '::1', 'localhost']) {
                assert.equal(isLoopbackAddress(address), true, address);
            }
        });

        it('detects the addresses that can be reached from the network', () => {
            for (const address of ['0.0.0.0', '::', '192.168.1.20', 'fe80::1']) {
                assert.equal(isLoopbackAddress(address), false, address);
            }
        });
    });

    describe('getServerUrls', () => {
        it('returns the URL of the address the server listens on', () => {
            assert.deepEqual(getServerUrls('127.0.0.1', 8081, interfaces), ['http://127.0.0.1:8081/']);
            assert.deepEqual(getServerUrls('192.168.1.20', 8081, interfaces), ['http://192.168.1.20:8081/']);
        });

        it('puts IPv6 addresses in brackets', () => {
            assert.deepEqual(getServerUrls('::1', 8081, interfaces), ['http://[::1]:8081/']);
        });

        it('returns the local URL and the IPv4 addresses of the network for all interfaces', () => {
            const expected = ['http://127.0.0.1:8081/', 'http://192.168.1.20:8081/', 'http://10.0.0.5:8081/'];
            assert.deepEqual(getServerUrls('0.0.0.0', 8081, interfaces), expected);
            assert.deepEqual(getServerUrls('::', 8081, interfaces), expected);
        });
    });
});
