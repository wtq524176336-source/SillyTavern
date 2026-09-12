import { getRequestHeaders } from '../script.js';

let savedSettings;
let busy = false;

/** Enables or disables proxy form controls while loading or saving. */
function setBusy(value) {
    busy = value;
    $('#network-proxy-block input, #network-proxy-block textarea, #network-proxy-save').prop('disabled', value);
}

/** Displays the server-confirmed settings and effective state. */
function showSettings(settings) {
    savedSettings = settings;
    $('#network-proxy-enabled').prop('checked', settings.enabled);
    $('#network-proxy-url').val(settings.url);
    $('#network-proxy-bypass').val(settings.bypass.join('\n'));
    $('#network-proxy-status').text(settings.enabled ? '当前状态：已启用网络代理。' : '当前状态：已关闭网络代理，后续请求使用直连。');
    $('#network-proxy-button .drawer-icon').attr('title', settings.enabled ? '网络代理：已开启' : '网络代理：已关闭');
}

/** Reads the current administrator-only configuration when opening the menu. */
async function loadNetworkProxy() {
    if (busy || $('#network-proxy-block').hasClass('openDrawer')) return;
    setBusy(true);
    $('#network-proxy-status').text('正在加载网络代理配置…');
    let loaded = false;
    try {
        const response = await fetch('/api/settings/request-proxy', { cache: 'no-store' });
        if (response.status === 403) throw new Error('只有管理员可以配置服务器网络代理。');
        if (!response.ok) throw new Error('无法加载网络代理配置；更新后请先重启酒馆服务。');
        showSettings(await response.json());
        loaded = true;
    } catch (error) {
        $('#network-proxy-status').text(error.message);
    } finally {
        setBusy(false);
        if (!loaded) {
            $('#network-proxy-block input, #network-proxy-block textarea, #network-proxy-save').prop('disabled', true);
        }
    }
}

/** Saves the form atomically and restores the switch if the server rejects the change. */
async function saveNetworkProxy() {
    if (busy) return;
    const settings = {
        enabled: $('#network-proxy-enabled').prop('checked'),
        url: String($('#network-proxy-url').val()).trim(),
        bypass: String($('#network-proxy-bypass').val()).split(/\r?\n/).map(host => host.trim()).filter(Boolean),
    };
    setBusy(true);
    $('#network-proxy-status').text('正在保存并应用…');
    try {
        const response = await fetch('/api/settings/request-proxy', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(settings),
        });
        if (response.status === 403) throw new Error('只有管理员可以配置服务器网络代理。');
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        showSettings(result);
        toastr.success('网络代理配置已永久保存，并立即应用于后续请求。');
    } catch (error) {
        $('#network-proxy-enabled').prop('checked', savedSettings.enabled);
        $('#network-proxy-status').text(`保存失败：${error.message}`);
    } finally {
        setBusy(false);
    }
}

/** Opens the proxy drawer with the keyboard using its existing click handler. */
function openProxyWithKeyboard(event) {
    if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.currentTarget.click();
    }
}

/** Binds the proxy drawer without changing existing settings-menu behavior. */
function initNetworkProxy() {
    $('#network-proxy-button .drawer-icon').on('click', loadNetworkProxy).on('keydown', openProxyWithKeyboard);
    $('#network-proxy-save').on('click', saveNetworkProxy);
    $('#network-proxy-enabled').on('change', saveNetworkProxy);
}

jQuery(initNetworkProxy);
