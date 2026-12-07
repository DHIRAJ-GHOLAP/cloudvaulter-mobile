import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

const REDIRECT_URI = 'cloudvaulter://auth';
const MOBILE_AUTH_URL = `https://app.cloudvaulter.space/mobile-auth?redirect_uri=${encodeURIComponent(REDIRECT_URI)}`;

/**
 * Opens Google Sign-In on the whitelisted HTTPS origin (app.cloudvaulter.space/mobile-auth)
 * and captures the Google ID token returned via the app deep-link scheme.
 */
export async function authenticateWithGoogleMobile(): Promise<string | null> {
  const result = await WebBrowser.openAuthSessionAsync(MOBILE_AUTH_URL, REDIRECT_URI);
  if (result.type === 'success' && result.url) {
    const tokenMatch = result.url.match(/[?&]token=([^&#]+)/);
    if (tokenMatch?.[1]) {
      return decodeURIComponent(tokenMatch[1]);
    }
  }
  return null;
}
