// @vitest-environment node
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterEach, describe, expect, it } from 'vitest';
import { LOCAL_POLICY } from '../test/FakeAnimesFhd.js';
import { AnimesFhdError, UnsafeUrlError } from './animesFhdErrors.js';
import { openUrl, PUBLIC_HTTPS, USER_AGENT } from './honestHttp.js';

const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

async function serve(listener: RequestListener): Promise<string> {
	const server = createServer(listener);
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const local = (extra = {}) => ({
	signal: AbortSignal.timeout(5000),
	policy: LOCAL_POLICY,
	...extra
});

describe('openUrl', () => {
	it('says who it is, and nothing that looks like a browser', async () => {
		let headers: string[] = [];
		const url = await serve((req, res) => {
			headers = req.rawHeaders;
			res.end('ok');
		});
		expect(await text(await openUrl(`${url}/a`, local()))).toBe('ok');
		const sent = Object.fromEntries(
			headers.flatMap((name, index) =>
				index % 2 ? [] : [[name.toLowerCase(), headers[index + 1]]]
			)
		);
		expect(Object.keys(sent).sort()).toEqual([
			'connection',
			'host',
			'user-agent'
		]);
		expect(sent['user-agent']).toBe(USER_AGENT);
	});

	it('the user agent carries the version of the package', () => {
		expect(USER_AGENT).toBe(
			`Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:159.0) Gecko/20100101 Firefox/159.0`
		);
	});

	it('follows redirects, and the extra headers stay with the first origin', async () => {
		const seen: (string | undefined)[] = [];
		const cdn = await serve((req, res) => {
			seen.push(req.headers.authorization);
			res.end('video');
		});
		const link = await serve((req, res) => {
			seen.push(req.headers.authorization);
			if (req.url === '/start')
				return void res.writeHead(302, { Location: '/next' }).end();
			res.writeHead(307, { Location: `${cdn}/file` }).end();
		});
		expect(
			await text(
				await openUrl(
					`${link}/start`,
					local({ headers: { Authorization: 'x' } })
				)
			)
		).toBe('video');
		expect(seen).toEqual(['x', 'x', undefined]);
	});

	it('gives up on a redirect loop', async () => {
		let count = 0;
		const url = await serve((_req, res) => {
			count += 1;
			res.writeHead(302, { Location: '/again' }).end();
		});
		await expect(openUrl(url, local())).rejects.toThrow(
			'redirecionamentos demais'
		);
		expect(count).toBe(6);
	});

	it('refuses other schemes, credentials and broken addresses', async () => {
		for (const url of [
			'http://example.com/a',
			'file:///etc/passwd',
			'ftp://example.com',
			'https://user:pass@example.com/',
			'nada'
		]) {
			await expect(
				openUrl(url, {
					signal: AbortSignal.timeout(1000),
					policy: PUBLIC_HTTPS
				}),
				url
			).rejects.toBeInstanceOf(UnsafeUrlError);
		}
	});

	it('refuses an address of the local network, written or resolved from a name', async () => {
		for (const host of [
			'127.0.0.1',
			'10.0.0.2',
			'[::1]',
			'2130706433',
			'localhost'
		]) {
			await expect(
				openUrl(`https://${host}:1/a`, {
					signal: AbortSignal.timeout(1000),
					policy: PUBLIC_HTTPS
				}),
				host
			).rejects.toBeInstanceOf(UnsafeUrlError);
		}
	});

	it('checks the destination of a redirect too', async () => {
		let wasReached = false;
		const inside = await serve((_req, res) => {
			wasReached = true;
			res.end();
		});
		const outside = await serve(
			(_req, res) =>
				void res
					.writeHead(307, {
						Location: inside.replace('127.0.0.1', '127.0.0.2')
					})
					.end()
		);
		const policy = {
			protocols: ['http:'],
			isAddressAllowed: (address: string) => address === '127.0.0.1'
		};
		await expect(openUrl(outside, local({ policy }))).rejects.toBeInstanceOf(
			UnsafeUrlError
		);
		await expect(
			openUrl(
				await serve(
					(_req, res) =>
						void res.writeHead(307, { Location: 'file:///etc/passwd' }).end()
				),
				local()
			)
		).rejects.toBeInstanceOf(UnsafeUrlError);
		expect(wasReached).toBe(false);
	});

	it('a silent server does not hold it, and the error names only the host', async () => {
		const url = await serve(() => {});
		const failure = await openUrl(
			`${url}/secret-path?_v=signed`,
			local({ idleTimeoutMs: 50 })
		).catch((error: unknown) => error as Error);
		expect(failure).toBeInstanceOf(AnimesFhdError);
		expect((failure as Error).message).toContain('sem resposta de 127.0.0.1');
		expect((failure as Error).message).not.toContain('signed');
	});

	it('stops when asked', async () => {
		const url = await serve(() => {});
		const stop = new AbortController();
		const opening = openUrl(url, local({ signal: stop.signal }));
		stop.abort();
		await expect(opening).rejects.toThrow();
	});
});
