import mongoose from 'mongoose';
import { Activity } from '../models/Activity';
import { Comment } from '../models/Comment';
import { File as FileModel } from '../models/File';
import { Invitation } from '../models/Invitation';
import { Notification } from '../models/Notification';
import { Project } from '../models/Project';
import { RefreshToken } from '../models/RefreshToken';
import { Sprint } from '../models/Sprint';
import { Task } from '../models/Task';
import { User } from '../models/User';
import { Whiteboard } from '../models/Whiteboard';

const MODELS = [
  { name: 'User', model: User },
  { name: 'RefreshToken', model: RefreshToken },
  { name: 'Project', model: Project },
  { name: 'Invitation', model: Invitation },
  { name: 'Task', model: Task },
  { name: 'Comment', model: Comment },
  { name: 'Sprint', model: Sprint },
  { name: 'File', model: FileModel },
  { name: 'Activity', model: Activity },
  { name: 'Notification', model: Notification },
  { name: 'Whiteboard', model: Whiteboard },
] as const;

function isLocalMongoUri(uri: string): boolean {
  const lowered = uri.toLowerCase();
  return (
    lowered.includes('://localhost') ||
    lowered.includes('@localhost') ||
    lowered.includes('://127.0.0.1') ||
    lowered.includes('@127.0.0.1') ||
    lowered.includes('://[::1]') ||
    lowered.includes('@[::1]') ||
    lowered.includes('://mongo:') ||
    lowered.includes('://mongo/')
  );
}

function formatSafeTarget(uri: string): string {
  try {
    const parsed = new URL(uri.replace(/^mongodb\+srv:/, 'https:').replace(/^mongodb:/, 'http:'));
    const dbName = parsed.pathname.replace(/^\//, '') || '(default)';
    return `${parsed.host}/${dbName}`;
  } catch {
    return '(unparsed host)';
  }
}

async function main() {
  // Intentionally do NOT import dotenv/config so local backend/.env is never picked up implicitly.
  const uri = (process.env.ATLAS_MONGO_URI || process.env.MONGO_URI || '').trim();
  const allowLocal = process.argv.includes('--allow-local');

  if (!uri) {
    console.error('Error: Set ATLAS_MONGO_URI (or MONGO_URI) explicitly before running this command.');
    process.exit(1);
  }

  if (!allowLocal && isLocalMongoUri(uri)) {
    console.error(
      'Refusing to initialize indexes against a local MongoDB URI. Pass your MongoDB Atlas URI in ATLAS_MONGO_URI (or pass --allow-local to override).',
    );
    process.exit(1);
  }

  console.log(`Connecting to MongoDB target: ${formatSafeTarget(uri)}`);
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });

  try {
    for (const entry of MODELS) {
      // createIndexes() builds missing schema indexes non-destructively without dropping data or extra indexes.
      await entry.model.createIndexes();
      const indexes = await entry.model.collection.indexes();
      const names = indexes.map((idx) => idx.name).filter(Boolean).join(', ');
      console.log(`✔ ${entry.name}: ${indexes.length} indexes verified [${names}]`);
    }
    console.log('All Taskora MongoDB indexes are initialized.');
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

main().catch((err) => {
  const code =
    err && typeof err === 'object' && 'code' in err ? ` (code: ${String((err as { code?: unknown }).code)})` : '';
  console.error(`Index initialization failed${code}:`, err instanceof Error ? err.message : err);
  process.exit(1);
});
