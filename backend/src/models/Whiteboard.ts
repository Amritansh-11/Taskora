import { Schema, model, type Document, type Types } from 'mongoose';

export interface WhiteboardDoc extends Document {
  _id: Types.ObjectId;
  projectId: Types.ObjectId;
  elements: Record<string, unknown>[];
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const whiteboardSchema = new Schema<WhiteboardDoc>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, unique: true },
    elements: { type: [Object], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export const Whiteboard = model<WhiteboardDoc>('Whiteboard', whiteboardSchema);
