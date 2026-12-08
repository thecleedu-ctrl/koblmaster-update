import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function home() {
  return process.env.KOBL_HOME || path.join(os.homedir(), 'Documents', '코블마스터');
}
export function file(...parts) {
  return path.join(home(), ...parts);
}
export function postsDir() {
  return file('글');
}
export function edition() {
  if (process.env.KOBL_EDITION) return { edition: process.env.KOBL_EDITION };
  try {
    return JSON.parse(fs.readFileSync(path.join(appDir, 'edition.json'), 'utf8'));
  } catch {
    return { edition: 'distribution' };
  }
}
