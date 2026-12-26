import { Schema, model, type Document, type Types } from 'mongoose';

export type SprintStatus = 'planned' | 'active' | 'completed';

export interface SprintDoc extends Document {
  _id: Types.ObjectId;
  projectId: Types.ObjectId;
  name: string;
  startDate: Date;
  endDate: Date;
  status: SprintStatus;
  createdAt: Date;
  updatedAt: Date;
}

const sprintSchema = new Schema<SprintDoc>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ['planned', 'active', 'completed'], default: 'planned' },
  },
  { timestamps: true },
);

sprintSchema.index({ projectId: 1, startDate: 1 });

export const Sprint = model<SprintDoc>('Sprint', sprintSchema);
