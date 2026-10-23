// Utility to get a cookie by name
function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    return parts.pop()?.split(';').shift() || null;
  }
  return null;
}

export const BASE_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:8000/api';

interface RequestOptions extends RequestInit {
  data?: any;
}

async function request(method: string, path: string, options: RequestOptions = {}) {
  const url = `${BASE_URL}${path}`;
  
  // Ensure we have a fresh CSRF token from cookies
  const csrfToken = getCookie('csrftoken') || '';
  
  const headers = new Headers(options.headers || {});
  
  // Only set Content-Type to JSON if we are not sending FormData
  const isFormData = options.data instanceof FormData || (options.body && options.body instanceof FormData);
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  
  // Set CSRF token for state-changing methods
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    headers.set('X-CSRFToken', csrfToken);
  }
  
  const config: RequestInit = {
    ...options,
    method,
    headers,
    // Crucial for SessionAuthentication and Cookies across CORS
    credentials: 'include',
  };

  if (options.data) {
    if (options.data instanceof FormData) {
      config.body = options.data;
    } else {
      config.body = JSON.stringify(options.data);
    }
  }

  const response = await fetch(url, config);
  
  if (response.status === 204) {
    return null;
  }

  const responseData = await response.json().catch(() => ({}));
  
  if (!response.ok) {
    // If unauthorized/unauthenticated and not trying to login, redirect to login
    if (response.status === 403 && path !== '/auth/login/' && responseData.detail?.includes('CSRF')) {
      // Refresh CSRF and retry once
      await api.get('/auth/csrf/');
      const retryToken = getCookie('csrftoken') || '';
      headers.set('X-CSRFToken', retryToken);
      const retryResponse = await fetch(url, { ...config, headers });
      if (retryResponse.ok) {
        return retryResponse.json().catch(() => ({}));
      }
    }
    
    const error = new Error(responseData.detail || responseData.message || responseData.error || 'API request failed');
    (error as any).status = response.status;
    (error as any).data = responseData;
    throw error;
  }

  return responseData;
}

async function requestBlob(path: string, options: RequestOptions = {}) {
  const url = path.startsWith('http') ? path : `${BASE_URL}${path}`;
  const config: RequestInit = {
    ...options,
    method: 'GET',
    credentials: 'include',
  };
  const response = await fetch(url, config);
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(
      errorData.detail
      || errorData.message
      || `Tải tệp thất bại: ${response.statusText}`
    );
  }
  return response.blob();
}

export const api = {
  get: (path: string, options?: RequestOptions) => request('GET', path, options),
  getBlob: (path: string, options?: RequestOptions) => requestBlob(path, options),
  post: (path: string, data?: any, options?: RequestOptions) => request('POST', path, { ...options, data }),
  put: (path: string, data?: any, options?: RequestOptions) => request('PUT', path, { ...options, data }),
  patch: (path: string, data?: any, options?: RequestOptions) => request('PATCH', path, { ...options, data }),
  delete: (path: string, options?: RequestOptions) => request('DELETE', path, options),
};
