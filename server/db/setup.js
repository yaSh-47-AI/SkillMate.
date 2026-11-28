import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../src/config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INITIAL_SKILLS = [
  { name: 'React', slug: 'react', category: 'Engineering' },
  { name: 'TypeScript', slug: 'typescript', category: 'Engineering' },
  { name: 'Node.js', slug: 'node-js', category: 'Engineering' },
  { name: 'PostgreSQL', slug: 'postgresql', category: 'Engineering' },
  { name: 'Python', slug: 'python', category: 'Engineering' },
  { name: 'Tailwind CSS', slug: 'tailwind-css', category: 'Engineering' },
  { name: 'Next.js', slug: 'next-js', category: 'Engineering' },
  { name: 'Go', slug: 'go', category: 'Engineering' },
  { name: 'UI/UX Design', slug: 'ui-ux-design', category: 'Design' },
  { name: 'Figma', slug: 'figma', category: 'Design' },
  { name: 'Design Systems', slug: 'design-systems', category: 'Design' },
  { name: 'Motion Design', slug: 'motion-design', category: 'Design' },
  { name: 'Machine Learning', slug: 'machine-learning', category: 'Data & AI' },
  { name: 'Data Visualization', slug: 'data-visualization', category: 'Data & AI' },
  { name: 'SQL Analytics', slug: 'sql-analytics', category: 'Data & AI' },
  { name: 'Prompt Engineering', slug: 'prompt-engineering', category: 'Data & AI' },
  { name: 'Product Strategy', slug: 'product-strategy', category: 'Product' },
  { name: 'User Research', slug: 'user-research', category: 'Product' },
  { name: 'Technical Writing', slug: 'technical-writing', category: 'Media & Writing' },
  { name: 'Public Speaking', slug: 'public-speaking', category: 'Media & Writing' },
  { name: 'Video Editing', slug: 'video-editing', category: 'Media & Writing' },
  { name: 'Photography', slug: 'photography', category: 'Media & Writing' },
  { name: 'Spanish', slug: 'spanish', category: 'Languages' },
  { name: 'Japanese', slug: 'japanese', category: 'Languages' },
];

const STARTER_CIRCLES = [
  {
    name: 'Full-Stack Builders',
    slug: 'full-stack-builders',
    topic: 'Engineering',
    description:
      'Peer code reviews, React + PostgreSQL architecture swaps, and weekend shipping accountability.',
  },
  {
    name: 'Quiet Systems & UI',
    slug: 'quiet-systems-ui',
    topic: 'Design',
    description:
      'Typography, component tokens, responsive craft, and Figma-to-CSS handoff critiques.',
  },
  {
    name: 'Applied ML Lab',
    slug: 'applied-ml-lab',
    topic: 'Data & AI',
    description:
      'Study group for PyTorch, evaluation harnesses, SQL pipelines, and practical ML projects.',
  },
  {
    name: 'Mock Interview Studio',
    slug: 'mock-interview-studio',
    topic: 'Career & Prep',
    description:
      'Pair up for 45-minute DSA, system design, and product sense practice sessions.',
  },
  {
    name: 'Founders & Product',
    slug: 'founders-and-product',
    topic: 'Product',
    description:
      'Student builders trading user research, positioning feedback, and early MVP teardowns.',
  },
  {
    name: 'Creative Media Exchange',
    slug: 'creative-media-exchange',
    topic: 'Media & Writing',
    description:
      'Trade video editing, photography color grading, and technical storytelling skills.',
  },
];

async function setupDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');

  console.log('[DB Setup] Applying schema.sql...');
  await pool.query(sql);

  console.log('[DB Setup] Seeding normalized skills and starter circles...');
  await withTransaction(async (client) => {
    for (const skill of INITIAL_SKILLS) {
      await client.query(
        `INSERT INTO skills (name, slug, category)
         VALUES ($1, $2, $3)
         ON CONFLICT (slug) DO UPDATE
           SET name = EXCLUDED.name,
               category = EXCLUDED.category`,
        [skill.name, skill.slug, skill.category]
      );
    }

    for (const circle of STARTER_CIRCLES) {
      const circleRes = await client.query(
        `INSERT INTO circles (name, slug, topic, description, is_private)
         VALUES ($1, $2, $3, $4, FALSE)
         ON CONFLICT (slug) DO UPDATE
           SET name = EXCLUDED.name,
               topic = EXCLUDED.topic,
               description = EXCLUDED.description
         RETURNING id`,
        [circle.name, circle.slug, circle.topic, circle.description]
      );

      await client.query(
        `INSERT INTO conversations (type, circle_id)
         VALUES ('circle', $1)
         ON CONFLICT (circle_id) DO NOTHING`,
        [circleRes.rows[0].id]
      );
    }
  });

  console.log('[DB Setup] Schema & seed complete.');
}

setupDatabase()
  .catch((err) => {
    console.error('[DB Setup] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
