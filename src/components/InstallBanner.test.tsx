// @vitest-environment jsdom
// "Add to your home screen": an install button where the browser offers one, the steps on iPhone and
// other Android browsers, and nothing on a computer, once added, or after ✕.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

// A fresh copy of install.ts each time, as if the page had just opened.
async function open(userAgent: string, { touchPoints = 0, standalone = false } = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  // jsdom has no touch screens.
  Object.defineProperty(navigator, 'maxTouchPoints', { value: touchPoints, configurable: true });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: standalone && query.includes('standalone') }));
  vi.resetModules();
  const install = await import('../install.ts');
  install.listenForInstall();
  const { InstallBanner } = await import('./InstallBanner.tsx');
  render(<InstallBanner />);
  return install;
}

// What Chrome sends when the app can be installed.
function offerInstall(outcome: 'accepted' | 'dismissed') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

const banner = () => screen.queryByRole('complementary', { name: 'Add to your home screen' });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('InstallBanner', () => {
  it('on iPhone, shows where Safari keeps Add to Home Screen', async () => {
    await open(IPHONE);
    expect(banner()).toBeTruthy();
    expect(banner()!.textContent).toContain('Add to Home Screen');
    expect(screen.getByLabelText('Share')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('treats an iPad, which says it is a Mac, as an iPhone', async () => {
    await open(MAC, { touchPoints: 5 });
    expect(banner()!.textContent).toContain('Add to Home Screen');
  });

  it('shows nothing on a computer', async () => {
    await open(MAC);
    expect(banner()).toBeNull();
  });

  it('shows nothing when the app is already on the home screen', async () => {
    await open(IPHONE, { standalone: true });
    expect(banner()).toBeNull();
  });

  it('on an Android browser that cannot install, shows the menu steps', async () => {
    await open(ANDROID);
    expect(banner()!.textContent).toContain('Install app');
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('on Android Chrome, Add opens the install box, and the banner goes once the app is added', async () => {
    await open(ANDROID);
    const event = offerInstall('accepted');
    expect(event.defaultPrevented).toBe(true);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add' }));
    expect(event.prompt).toHaveBeenCalled();
    expect(banner()).toBeNull();
  });

  it('if the install box is closed without adding, shows the steps instead of a button that no longer works', async () => {
    await open(ANDROID);
    offerInstall('dismissed');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add' }));
    expect(banner()!.textContent).toContain('Install app');
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('goes once the app is added from the browser menu', async () => {
    await open(ANDROID);
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(banner()).toBeNull();
  });

  it('stays hidden after ✕, even after the app is opened again', async () => {
    await open(IPHONE);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Not now' }));
    expect(banner()).toBeNull();
    cleanup();
    await open(IPHONE);
    expect(banner()).toBeNull();
  });

  it('hides while the user types', async () => {
    await open(IPHONE);
    const input = document.body.appendChild(document.createElement('input'));
    fireEvent.focusIn(input);
    expect(banner()!.className).toContain('hidden');
    fireEvent.focusOut(input);
    expect(banner()!.className).not.toContain('hidden');
    input.remove();
  });
});
