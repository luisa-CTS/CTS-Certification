// Draws the CTS certificate as a one-page landscape PDF with a QR code to its public verification page.
import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { Certificate } from "../../shared/types";
import { cert } from "./content";

const require = createRequire(import.meta.url);
const BEBAS = require.resolve("@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff");

const NAVY = "#0D1D2C";
const NAVY2 = "#16304A";
const ORANGE = "#FF582B";
const WHITE = "#FFFFFF";
const GRAY = "#A1A1A1";

export const verifyUrl = (baseUrl: string, id: string) => `${baseUrl.replace(/\/+$/, "")}/verify/${encodeURIComponent(id)}`;

export async function certificatePdf(c: Certificate, baseUrl: string): Promise<Buffer> {
  const url = verifyUrl(baseUrl, c.id);
  const qr = await QRCode.toBuffer(url, { margin: 1, width: 240, color: { dark: NAVY, light: WHITE } });

  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, info: { Title: `${cert.title} - ${c.name}`, Author: "CTS" } });
  doc.registerFont("Bebas", BEBAS);
  const chunks: Buffer[] = [];
  doc.on("data", (b: Buffer) => chunks.push(b));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const W = doc.page.width;
  const H = doc.page.height;

  // Blueprint background.
  doc.rect(0, 0, W, H).fill(NAVY);
  doc.save().lineWidth(0.4).strokeColor("#7FB3FF").strokeOpacity(0.08);
  for (let x = 0; x <= W; x += 20) doc.moveTo(x, 0).lineTo(x, H).stroke();
  for (let y = 0; y <= H; y += 20) doc.moveTo(0, y).lineTo(W, y).stroke();
  doc.restore();

  // Sheet border + orange stripe.
  doc.lineWidth(2).strokeColor(GRAY).strokeOpacity(0.6).rect(24, 24, W - 48, H - 48).stroke();
  doc.strokeOpacity(1);
  doc.rect(24, 24, 10, H - 48).fill(ORANGE);

  // CTS mark.
  doc.rect(60, 52, 58, 40).fill(ORANGE);
  doc.fillColor(WHITE).font("Helvetica").fontSize(24).text("cts", 60, 60, { width: 58, align: "center" });
  doc.fillColor(ORANGE).font("Bebas").fontSize(13).text("CONSTRUCTION\nTECHNOLOGY\nSTUDIO", 126, 55, { lineGap: -3 });

  doc.fillColor(GRAY).font("Bebas").fontSize(16).text("NO BULL. JUST BUILD.", 0, 64, { width: W - 60, align: "right" });

  // Headline.
  doc.fillColor(WHITE).font("Bebas").fontSize(30).text("THIS CERTIFIES THAT", 60, 140, { characterSpacing: 2 });
  doc.fillColor(WHITE).font("Bebas").fontSize(64).text(c.name.toUpperCase(), 60, 172, { width: W - 120 });
  doc.fillColor(GRAY).font("Helvetica").fontSize(13)
    .text("completed the CTS onboarding modules and passed the final exam, earning the title", 60, 252, { width: W - 340 });
  doc.fillColor(ORANGE).font("Bebas").fontSize(48).text(cert.title.toUpperCase(), 60, 280, { width: W - 340 });

  // Title block.
  const y0 = H - 150;
  doc.lineWidth(1).strokeColor(GRAY).strokeOpacity(0.6);
  doc.rect(60, y0, W - 330, 90).stroke();
  doc.moveTo(60, y0 + 45).lineTo(W - 270, y0 + 45).stroke();
  const col = (W - 330) / 3;
  doc.moveTo(60 + col, y0).lineTo(60 + col, y0 + 45).stroke();
  doc.moveTo(60 + col * 2, y0).lineTo(60 + col * 2, y0 + 45).stroke();
  doc.strokeOpacity(1);
  const cell = (label: string, value: string, x: number, y: number, w: number) => {
    doc.fillColor(GRAY).font("Helvetica").fontSize(7).text(label, x + 8, y + 6, { width: w - 16 });
    doc.fillColor(WHITE).font("Bebas").fontSize(20).text(value, x + 8, y + 17, { width: w - 16 });
  };
  const issued = new Date(c.issuedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  cell("ISSUED", issued.toUpperCase(), 60, y0, col);
  cell("FINAL EXAM SCORE", `${c.pct}%`, 60 + col, y0, col);
  cell("CERTIFICATE ID", c.id, 60 + col * 2, y0, col);
  cell("VERIFY AT", url.replace(/^https?:\/\//, ""), 60, y0 + 45, W - 330);

  // Stamp + QR code.
  doc.save().rotate(-10, { origin: [W - 170, 200] });
  doc.lineWidth(3).strokeColor(ORANGE).rect(W - 260, 165, 180, 70).stroke();
  doc.fillColor(ORANGE).font("Bebas").fontSize(34).text("APPROVED", W - 260, 175, { width: 180, align: "center" });
  doc.font("Helvetica").fontSize(7).text("CTS · NO BULL, JUST BUILD", W - 260, 213, { width: 180, align: "center" });
  doc.restore();
  doc.rect(W - 240, y0 - 30, 150, 150).fill(WHITE);
  doc.image(qr, W - 235, y0 - 25, { width: 140 });
  doc.fillColor(GRAY).font("Helvetica").fontSize(7).text("SCAN TO VERIFY", W - 240, y0 + 124, { width: 150, align: "center" });

  doc.rect(0, H - 12, W, 12).fill(NAVY2);
  doc.end();
  return done;
}
