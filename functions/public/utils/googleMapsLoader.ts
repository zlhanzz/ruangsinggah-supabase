/**
 * On-demand singleton loader for the Google Maps JavaScript SDK.
 * Keeps public search/detail pages free of external Google Maps script downloads and
 * loads the SDK strictly when internal forms or map pickers are activated.
 */

let googleMapsLoadPromise: Promise<any> | null = null;

export function loadGoogleMapsScript(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not available'));
  }

  const existingGoogle = (window as any).google;
  if (existingGoogle?.maps) {
    return Promise.resolve(existingGoogle);
  }

  if (googleMapsLoadPromise) {
    return googleMapsLoadPromise;
  }

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  if (!apiKey) {
    return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY belum dikonfigurasi'));
  }

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-rs-gmaps-loader="true"], script[src*="maps.googleapis.com/maps/api/js"]'
    );

    const checkReady = () => {
      const g = (window as any).google;
      if (g?.maps) {
        resolve(g);
        return true;
      }
      return false;
    };

    if (existingScript) {
      if (checkReady()) return;
      existingScript.addEventListener('load', () => {
        if (!checkReady()) {
          googleMapsLoadPromise = null;
          reject(new Error('Google Maps SDK dimuat tetapi objek google.maps tidak tersedia'));
        }
      });
      existingScript.addEventListener('error', () => {
        googleMapsLoadPromise = null;
        reject(new Error('Gagal memuat Google Maps SDK'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places,routes,geometry`;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-rs-gmaps-loader', 'true');

    script.onload = () => {
      if (!checkReady()) {
        // Fallback short poll in case loading=async or sub-modules initialize on next microtask
        let attempts = 0;
        const timer = window.setInterval(() => {
          attempts += 1;
          if (checkReady()) {
            window.clearInterval(timer);
          } else if (attempts >= 20) {
            window.clearInterval(timer);
            googleMapsLoadPromise = null;
            reject(new Error('Google Maps SDK timeout saat inisialisasi'));
          }
        }, 50);
      }
    };

    script.onerror = () => {
      googleMapsLoadPromise = null;
      script.remove();
      reject(new Error('Gagal memuat skrip Google Maps API'));
    };

    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}
