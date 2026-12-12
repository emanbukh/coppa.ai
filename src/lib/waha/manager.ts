import { log } from "@/lib/log";
import type { WahaConfig, WahaSession } from "@/lib/waha/types";

export class WahaManager {
  constructor(private readonly config: WahaConfig) {}

  private async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.config.apiUrl.replace(/\/$/, "")}${path}`;
    const headers: Record<string, string> = {
      "X-Api-Key": this.config.apiKey,
      "Content-Type": "application/json",
    };

    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`WAHA ${method} ${path} failed with ${response.status}: ${text}`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("json")) {
      return (await response.json()) as T;
    }
    return undefined as T;
  }

  /**
   * Create a session, start it, and request a pairing code.
   * Returns the pairing code returned by WAHA.
   */
  async createSession(sessionName: string, phoneNumber: string): Promise<{ pairingCode: string }> {
    log.info("waha: creating session", { session: sessionName, phone: phoneNumber });

    // 1. Create or update the session (handle "already exists")
    try {
      await this.request("POST", "/api/sessions", {
        name: sessionName,
        config: { phoneNumber },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("already exists")) {
        log.info("waha: session already exists, updating", { session: sessionName });
        await this.request("PUT", `/api/sessions/${sessionName}`, {
          config: { phoneNumber },
        });
      } else {
        throw err;
      }
    }

    // 2. Start the session (ignore if already running)
    try {
      await this.request("POST", `/api/sessions/${sessionName}/start`);
    } catch { /* session may already be running */ }

    // 3. Request a pairing code (NOWEB engine doesn't support 'method' parameter)
    const result = await this.request<{ code: string }>(
      "POST",
      `/api/${sessionName}/auth/request-code`,
      { phoneNumber },
    );

    log.info("waha: session created and pairing code requested", { session: sessionName });
    return { pairingCode: result.code };
  }

  /** Start an existing session. */
  async startSession(sessionName: string): Promise<void> {
    log.info("waha: starting session", { session: sessionName });
    await this.request("POST", `/api/sessions/${sessionName}/start`);
  }

  /** Stop a running session. */
  async stopSession(sessionName: string): Promise<void> {
    log.info("waha: stopping session", { session: sessionName });
    await this.request("POST", `/api/sessions/${sessionName}/stop`);
  }

  /** Return the session by name, or null if not found. */
  async getSessionStatus(sessionName: string): Promise<WahaSession | null> {
    const sessions = await this.request<WahaSession[]>("GET", "/api/sessions");
    const session = sessions.find((s) => s.name === sessionName) ?? null;
    return session;
  }

  /** Delete a session permanently. */
  async deleteSession(sessionName: string): Promise<void> {
    log.info("waha: deleting session", { session: sessionName });
    await this.request("DELETE", `/api/sessions/${sessionName}`);
  }

  /** Return all sessions with status WORKING. */
  async listActiveSessions(): Promise<WahaSession[]> {
    const sessions = await this.request<WahaSession[]>("GET", "/api/sessions");
    return sessions.filter((s) => s.status === "WORKING");
  }

  /** Send a plain-text message via a running session. */
  async sendText(sessionName: string, chatId: string, text: string): Promise<void> {
    await this.request("POST", "/api/sendText", {
      session: sessionName,
      chatId,
      text,
    });
  }
}

/**
 * Factory: reads WAHA_API_URL + WAHA_API_KEY from env.
 * Returns null when either variable is unset (WhatsApp features disabled).
 */
export function createWahaManager(): WahaManager | null {
  const apiUrl = process.env.WAHA_API_URL;
  const apiKey = process.env.WAHA_API_KEY;
  if (!apiUrl || !apiKey) return null;
  return new WahaManager({ apiUrl, apiKey });
}
