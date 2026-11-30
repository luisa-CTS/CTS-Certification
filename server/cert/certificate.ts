// Draws the CTS certificate as a one-page landscape PDF with a QR code to its public verification page
// and the player's hero as it finished the game (gear worn + power-ups earned).
import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { DEFAULT_WEAR, type GearSlot } from "../../shared/gear";
import { heroPalette, heroRows } from "../../shared/hero";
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

/** How the player's hero looks: power-up icons earned and gear worn (see shared/hero.ts). */
export interface HeroLook {
  earned: string[];
  wearing: Record<GearSlot, string>;
}

/** Draws the hero in its victory pose as vector pixels, `px` points per pixel, top-centered on (cx, top). */
function drawHero(doc: PDFKit.PDFDocument, look: HeroLook, cx: number, top: number, px: number) {
  const earned = new Set(look.earned);
  const pal = heroPalette(earned, look.wearing);
  const rows = heroRows("victory", earned, look.wearing);
  const left = cx - (Math.max(...rows.map((r) => r.length)) * px) / 2;
  // One rectangle per run of same-colored pixels, a hair oversized so viewers don't show seams between them.
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const color = pal[row[x]];
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      if (color) doc.rect(left + x * px, top + y * px, (end - x) * px + 0.3, px + 0.3).fill(color);
      x = end;
    }
  });
}

export async function certificatePdf(c: Certificate, baseUrl: string, look: HeroLook = { earned: [], wearing: DEFAULT_WEAR }): Promise<Buffer> {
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

  // Headline. The left column stops before the hero/stamp column; long names and titles shrink to one line.
  const LEFT_W = W - 340;
  const fit = (text: string, max: number, min: number) => {
    doc.font("Bebas");
    let size = max;
    while (size > min && doc.fontSize(size).widthOfString(text) > LEFT_W) size -= 2;
    return size;
  };
  doc.fillColor(WHITE).font("Bebas").fontSize(30).text("THIS CERTIFIES THAT", 60, 140, { characterSpacing: 2 });
  const name = c.name.toUpperCase();
  const nameSize = fit(name, 64, 30);
  doc.fillColor(WHITE).font("Bebas").fontSize(nameSize).text(name, 60, 172 + (64 - nameSize) * 0.8, { width: LEFT_W });
  doc.fillColor(GRAY).font("Helvetica").fontSize(13)
    .text("completed the CTS Certification and passed the final exam, earning the title", 60, 252, { width: LEFT_W });
  const title = cert.title.toUpperCase();
  doc.fillColor(ORANGE).font("Bebas").fontSize(fit(title, 48, 28)).text(title, 60, 280, { width: LEFT_W });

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

  // Right column, centered over the QR code: the player's crew member as it finished the game, then the stamp.
  const cx = W - 165;
  drawHero(doc, look, cx, 56, 5); // 60 x 80 pt
  doc.rect(cx - 45, 137, 90, 6).fill(ORANGE); // steel beam the hero stands on
  for (let x = cx - 39; x < cx + 42; x += 12) doc.rect(x, 139, 2, 2).fill(NAVY);
  doc.fillColor(WHITE).font("Bebas").fontSize(13).text("AS-BUILT", cx - 90, 149, { width: 180, align: "center", characterSpacing: 1 });
  doc.fillColor(GRAY).font("Helvetica").fontSize(6.5).text("FINAL LOOK IN THE GAME", cx - 90, 163, { width: 180, align: "center" });

  doc.save().rotate(-10, { origin: [cx, 262] });
  doc.lineWidth(3).strokeColor(ORANGE).rect(cx - 85, 230, 170, 64).stroke();
  doc.fillColor(ORANGE).font("Bebas").fontSize(32).text("APPROVED", cx - 85, 238, { width: 170, align: "center" });
  doc.font("Helvetica").fontSize(7).text("CTS · NO BULL, JUST BUILD", cx - 85, 274, { width: 170, align: "center" });
  doc.restore();
  doc.rect(W - 240, y0 - 30, 150, 150).fill(WHITE);
  doc.image(qr, W - 235, y0 - 25, { width: 140 });
  doc.fillColor(GRAY).font("Helvetica").fontSize(7).text("SCAN TO VERIFY", W - 240, y0 + 124, { width: 150, align: "center" });

  doc.rect(0, H - 12, W, 12).fill(NAVY2);
  doc.end();
  return done;
}
