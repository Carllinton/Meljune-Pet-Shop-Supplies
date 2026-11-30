import axios from "axios";
import { getToken, logout } from "./auth";

// Production uses a hosted API URL when configured. Keep localhost for local development only.
const apiBaseURL =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://localhost:5000/api" : "/api");

const api = axios.create({
    baseURL: apiBaseURL,
});

// Attach JWT token to API requests
api.interceptors.request.use(
    (config) => {
        const token = getToken();

        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Handle expired/invalid authentication
api.interceptors.response.use(
    (response) => response,
    (error) => {
        const status = error.response?.status;
        const requestUrl = error.config?.url || "";

        // Don't automatically logout from the login request itself.
        if (
            status === 401 &&
            !requestUrl.includes("/auth/login")
        ) {
            logout();

            if (window.location.pathname !== "/login") {
                window.location.href = "/login";
            }
        }

        return Promise.reject(error);
    }
);

export default api;
