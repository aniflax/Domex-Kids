import { Hono } from 'hono';
import type { Env } from '../index';

export const publicRoutes = new Hono<{ Bindings: Env }>();

// GET /categories - Public categories
publicRoutes.get('/categories', async (c) => {
  const categories = await c.env.DB.prepare(`
    SELECT id, document_id, title, description, image_url, show_on_homepage
    FROM categories WHERE published_at IS NOT NULL ORDER BY title ASC
  `).all();

  return c.json({
    data: (categories.results || []).map((cat: any) => ({
      id: cat.id,
      documentId: cat.document_id,
      title: cat.title,
      name: cat.title,
      description: cat.description,
      image: cat.image_url,
      showOnHomepage: Boolean(cat.show_on_homepage),
    })),
  });
});

// GET /videos - Public videos
publicRoutes.get('/videos', async (c) => {
  const videos = await c.env.DB.prepare(`
    SELECT * FROM videos WHERE published_at IS NOT NULL ORDER BY sort_order ASC, created_at DESC
  `).all();

  return c.json({
    data: (videos.results || []).map((v: any) => ({
      id: v.video_id,
      title: v.title,
      platform: v.platform,
      thumbnail: v.thumbnail,
    })),
  });
});

// GET /home-categories - Categories for homepage
publicRoutes.get('/home-categories', async (c) => {
  const categories = await c.env.DB.prepare(`
    SELECT id, document_id, title, description, image_url
    FROM categories WHERE published_at IS NOT NULL AND show_on_homepage = 1 ORDER BY title ASC
  `).all();

  return c.json({
    data: (categories.results || []).map((cat: any) => ({
      id: cat.id,
      documentId: cat.document_id,
      name: cat.title,
      description: cat.description,
      image: cat.image_url,
    })),
  });
});
