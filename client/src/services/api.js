import axios from "axios";

const apiBase = import.meta.env.VITE_API_URL || "http://localhost:4000/api/v1";
export const apiOrigin = new URL(apiBase).origin;

export const api = axios.create({
  baseURL: apiBase,
  timeout: 15000,
  headers: { "content-type": "application/json" }
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("dm-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function getErrorMessage(error) {
  return error?.response?.data?.error?.message || error?.message || "Something went wrong";
}

export function unwrap(response) {
  return response.data.data;
}
