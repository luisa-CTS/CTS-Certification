import { describe, expect, it } from "vitest";
import type { Request, Response } from "express";
import { currentUser, isCtsEmail, isManager, startSession } from "../server/auth";

function sessionCookie(email: string): string {
  let header = "";
  const res = { setHeader: (_k: string, v: string) => { header = v; } } as unknown as Response;
  startSession(res, { email, name: "x" });
  return header.split(";")[0];
}

const reqWith = (cookie: string) => ({ headers: { cookie } }) as unknown as Request;

describe("auth", () => {
  it("only accepts the CTS domain", () => {
    expect(isCtsEmail("someone@ctsbim.com")).toBe(true);
    expect(isCtsEmail("Someone@CTSBIM.com")).toBe(true);
    expect(isCtsEmail("someone@gmail.com")).toBe(false);
    expect(isCtsEmail("someone@ctsbim.com.evil.io")).toBe(false);
  });

  it("knows the managers", () => {
    expect(isManager("LCUADROS@ctsbim.com")).toBe(true);
    expect(isManager("new.hire@ctsbim.com")).toBe(false);
  });

  it("round-trips a signed session and rejects tampering", () => {
    const cookie = sessionCookie("new.hire@ctsbim.com");
    expect(currentUser(reqWith(cookie))?.email).toBe("new.hire@ctsbim.com");

    const [name, value] = cookie.split("=");
    const [body, mac] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ email: "lcuadros@ctsbim.com", name: "x", exp: Date.now() + 1e9 })).toString("base64url");
    expect(currentUser(reqWith(`${name}=${forged}.${mac}`))).toBeNull();
    expect(currentUser(reqWith(`${name}=${body}.AAAA`))).toBeNull();
    expect(currentUser(reqWith(""))).toBeNull();
  });
});
