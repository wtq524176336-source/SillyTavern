import process from 'node:process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import yaml from 'yaml';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import { ProxyAgent } from 'proxy-agent';
import { getConfig, color } from './util.js';

const LOG_HEADER = '[Request Proxy]';
const directHttpAgent = http.globalAgent;
const directHttpsAgent = https.globalAgent;
const proxyEnvKeys = ['http_proxy', 'https_proxy', 'all_proxy', 'no_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY'];
const originalProxyEnv = Object.fromEntries(proxyEnvKeys.map(key => [key, process.env[key]]));
const proxyAgent = new ProxyAgent();
let configPath;
let currentSettings = { enabled: false, url: '', bypass: [] };

/**
 * Applies network proxy settings to subsequent HTTP requests without closing active requests.
 * @param {{enabled: boolean, url: string, bypass: string[]}} settings Proxy settings
 */
function applyRequestProxy(settings) {
    if (settings.enabled) {
        for (const key of proxyEnvKeys) {
            process.env[key] = key.toLowerCase() === 'no_proxy' ? settings.bypass.join(',') : settings.url;
        }
        http.globalAgent = proxyAgent;
        https.globalAgent = proxyAgent;
    } else {
        http.globalAgent = directHttpAgent;
        https.globalAgent = directHttpsAgent;
        for (const key of proxyEnvKeys) {
            if (originalProxyEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = originalProxyEnv[key];
            }
        }
    }
    currentSettings = structuredClone(settings);
    console.info(LOG_HEADER, settings.enabled ? 'Enabled' : 'Disabled');
}

/**
 * Validates proxy input before persisting or applying it.
 * @param {{enabled: boolean, url: string, bypass: string[]}} settings Proxy settings
 */
export function validateRequestProxy(settings) {
    if (typeof settings.enabled !== 'boolean' || typeof settings.url !== 'string'
        || !Array.isArray(settings.bypass) || settings.bypass.some(host => typeof host !== 'string' || !host.trim())) {
        throw new Error('代理配置格式不正确。');
    }
    if (!settings.url) {
        if (settings.enabled) throw new Error('请先填写网络代理地址，再开启代理。');
        return;
    }
    let url;
    try {
        url = new URL(settings.url);
    } catch {
        throw new Error('请输入完整的网络代理地址，例如 http://127.0.0.1:16023。');
    }
    if (!url.hostname || !['http:', 'https:', 'socks:', 'socks4:', 'socks4a:', 'socks5:', 'socks5h:'].includes(url.protocol)) {
        throw new Error('网络代理地址需要使用 HTTP、HTTPS 或 SOCKS 协议。');
    }
}

/** Returns a copy of the currently applied server-wide network proxy settings. */
export function getRequestProxySettings() {
    return structuredClone(currentSettings);
}

/**
 * Persists only the requestProxy section and applies it after a successful atomic write.
 * @param {{enabled: boolean, url: string, bypass: string[]}} settings Proxy settings
 */
export function saveRequestProxySettings(settings) {
    const document = yaml.parseDocument(fs.readFileSync(configPath, 'utf8'));
    if (document.errors.length) throw document.errors[0];
    for (const key of ['enabled', 'url', 'bypass']) {
        document.setIn(['requestProxy', key], settings[key]);
    }
    writeFileAtomicSync(configPath, document.toString(), { encoding: 'utf8' });
    getConfig().requestProxy = structuredClone(settings);
    applyRequestProxy(settings);
}

/**
 * Initializes the network proxy using startup settings and the active configuration file.
 * @param {{enabled: boolean, url: string, bypass: string[]}} settings Startup proxy settings
 * @param {string} filePath Active config.yaml path
 */
export default function initRequestProxy(settings, filePath) {
    configPath = filePath;
    const normalized = { enabled: Boolean(settings.enabled), url: String(settings.url || ''), bypass: settings.bypass };
    try {
        validateRequestProxy(normalized);
        applyRequestProxy(normalized);
    } catch (error) {
        applyRequestProxy({ ...normalized, enabled: false });
        console.error(color.red(LOG_HEADER), error.message);
    }
}
