/**
 * Where page content comes from (SPEC §13.3, §7.7). Production sets
 * `CONTENT_SOURCE=prismic` and reads the published repository named in prismic.config.json;
 * local runs, CI and preview deploys render `fixtures/*.json` (Content API shape), so tests never
 * depend on the network or on what an editor last published.
 */
import type { Content } from '@prismicio/client';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@/prismicio';

export type PageDocument = Content.HomepageDocument | Content.PageDocument;

export const contentSource = (): 'fixture' | 'prismic' =>
  process.env.CONTENT_SOURCE === 'prismic' ? 'prismic' : 'fixture';

async function fixture<T>(name: string): Promise<T | null> {
  try {
    const text = await readFile(join(process.cwd(), 'fixtures', `${name}.json`), 'utf8');
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** The shared CTA block comes through `fetchLinks`-style `data` on the relationship (SPEC §6.3 #2). */
const CTA_FETCH = ['cta_block.title', 'cta_block.text', 'cta_block.button'];

export async function getHomepage(): Promise<Content.HomepageDocument | null> {
  if (contentSource() === 'fixture') return fixture<Content.HomepageDocument>('homepage');
  return createClient()
    .getSingle('homepage', { fetchLinks: CTA_FETCH })
    .catch(() => null);
}

export async function getPage(uid: string): Promise<Content.PageDocument | null> {
  if (!/^[a-z0-9-]{1,64}$/.test(uid)) return null;
  if (contentSource() === 'fixture') return fixture<Content.PageDocument>(uid);
  return createClient()
    .getByUID('page', uid, { fetchLinks: CTA_FETCH })
    .catch(() => null);
}
