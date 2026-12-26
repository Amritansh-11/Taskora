import { Schema, model, type Document, type Types } from 'mongoose';

export interface CommentDoc extends Document {
  _id: Types.ObjectId;
  taskId: Types.ObjectId;
  projectId: Types.ObjectId;
  authorId: Types.ObjectId;
  body: string;
  parentId: Types.ObjectId | null;
  mentions: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<CommentDoc>(
  {
    taskId: { type: Schema.Types.ObjectId, ref: 'Task', required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    parentId: { type: Schema.Types.ObjectId, ref: 'Comment', default: null },
    mentions: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  },
  { timestamps: true },
);

commentSchema.index({ taskId: 1, createdAt: 1 });

export const Comment = model<CommentDoc>('Comment', commentSchema);
