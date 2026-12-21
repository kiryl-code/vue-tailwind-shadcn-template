import { ApiError } from "@/errors/apiError";

export type RequestMethods = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
type QueryParameters = Record<string, string | number | boolean | undefined | null>;
interface ErrorBody { message?: string }

export abstract class Http {
    private readonly baseUrl: string = import.meta.env.VITE_API_URL ?? "http://localhost:8080/api";
    private readonly refreshPath = "/auth/refresh";

    private static isConfigured = false;
    private static getToken: () => string = () => "";
    private static onUnauthorized: () => void = () => {};
    private static setToken: (_: string) => void = (_: string) => {};

    public static configure(getToken: () => string, onUnauthorized: () => void, setToken: (_: string) => void) {
        if (Http.isConfigured) { throw new Error("Illegal action: reconfigure Http"); }
        Http.getToken = getToken;
        Http.onUnauthorized = onUnauthorized;
        Http.setToken = setToken;
        Http.isConfigured = true;
    }

    private async sendRequest<T>(path: string, requestMethod: RequestMethods = "GET", body?: unknown, isRetry = false): Promise<T> {
        const headers: Record<string, string> = { 
            "Accept": "application/json",
        };

        const token = Http.getToken();
        if (token) {
            headers["Authorization"] = "Bearer " + token;
        }

        const requestInfo: RequestInit = { 
            method: requestMethod, 
            credentials: "include",
            headers
        };

        if (body instanceof FormData) {
            requestInfo.body = body;
        } else if (body !== undefined) {
            headers["Content-Type"] = "application/json";
            requestInfo.body = JSON.stringify(body);
        }

        let response: Response;
        try {
            response = await fetch(this.baseUrl + path, requestInfo);
        } catch (error) {
            const message = error instanceof Error ? error.message : "Unknown error";
            throw new ApiError(0, "Could not reach the server", message);
        }

        if (response.ok) {
            return response.status === 204 ? (undefined as T) : response.json();
        }

        if (response.status === 401 && token) {
            if (!isRetry && path !== this.refreshPath && await this.tryRefresh()) {
                return this.sendRequest<T>(path, requestMethod, body, true);
            }
            Http.onUnauthorized();
        }

        throw await this.buildError(response);
    }

    private async buildError(response: Response): Promise<ApiError> {
        const body: ErrorBody = await response.json().catch(() => ({}));
        return new ApiError(response.status, body.message ?? response.statusText, body.message ?? "");
    }

    private async tryRefresh(): Promise<boolean> {
        try {
            const response = await fetch(this.baseUrl + this.refreshPath, {
                method: "POST",
                credentials: "include"
            });
            if (!response.ok) {
                return false;
            }
            const data = await response.json();
            if (typeof data.token !== "string") {
                return false;
            }
            Http.setToken(data.token);
            return true;
        } catch {
            return false;
        }
    }

    protected async get<T>(path: string, queryParameters?: QueryParameters): Promise<T> {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(queryParameters ?? {})) {
            if (value !== undefined && value !== null && value !== "") {
                params.set(key, String(value));
            }
        }
        const query = params.toString();
        return await this.sendRequest<T>(query ? `${path}?${query}` : path, "GET");
    }

    protected async post<T>(path: string, body?: unknown): Promise<T> {
        return await this.sendRequest<T>(path, "POST", body);
    }

    protected async put<T>(path: string, body?: unknown): Promise<T> {
        return await this.sendRequest<T>(path, "PUT", body);
    }

    protected async patch<T>(path: string, body?: unknown): Promise<T> {
        return await this.sendRequest<T>(path, "PATCH", body);
    }

    protected async delete<T>(path: string): Promise<T> {
        return await this.sendRequest<T>(path, "DELETE");
    }
}