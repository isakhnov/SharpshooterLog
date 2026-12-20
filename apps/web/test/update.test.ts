import { describe, expect, it } from 'vitest';
import { isNewer, pick } from '../src/lib/update';

const rel = (tag: string, apk = true, extra = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/x/releases/tag/${tag}`,
  assets: apk ? [{ name: `sharpshooterlog-${tag.slice(1)}.apk`, browser_download_url: `https://dl/${tag}.apk` }] : [],
  ...extra,
});

describe('update check', () => {
  it('compares versions by number, and a -dev build is older than its release', () => {
    expect(isNewer('0.10.0', '0.9.3')).toBe(true);
    expect(isNewer('0.2', '0.2.0')).toBe(false);
    expect(isNewer('0.2.0', '0.2.0-dev.14')).toBe(true);
    expect(isNewer('0.2.0', '0.2.1-dev.3')).toBe(false);
    expect(isNewer('0.1.0', '0.1.0')).toBe(false);
  });
  it('picks the newest release with an APK, skipping drafts, prereleases and other tags', () => {
    const list = [rel('v0.3.0', false), rel('v0.2.1'), rel('v0.4.0', true, { draft: true }), rel('v0.5.0', true, { prerelease: true }), rel('model-x'), rel('v0.2.0')];
    expect(pick(list, '0.1.0')).toEqual({ version: '0.2.1', apkUrl: 'https://dl/v0.2.1.apk', pageUrl: 'https://github.com/x/releases/tag/v0.2.1' });
    expect(pick(list, '0.2.1')).toBeNull();
  });
});
