export const BASE_URL = import.meta.env.VITE_API_BASE_URL;
export const TIMEOUT = import.meta.env.VITE_TIMEOUT
  ? parseInt(import.meta.env.VITE_TIMEOUT, 10)
  : 300000;