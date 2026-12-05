import mongoose, { Schema, Document } from 'mongoose';

export interface IHeaderCategory extends Document {
    name: string;
    iconLibrary: string;
    iconName: string;
    /** Optional picture for the customer app's category tab; without it the icon is shown. */
    image?: string;
    /** GST slab for everything in this header category whose category has no GST of its own. */
    taxId?: mongoose.Types.ObjectId | null;
    slug: string;
    relatedCategory?: string; // Links to a product category
    order: number;
    status: 'Published' | 'Unpublished';
    /** Days after delivery a customer can return/exchange products of this header category. Unset = marketplace default. */
    returnWindowDays?: number;
    translations?: Record<string, Record<string, string>>;
    createdAt: Date;
    updatedAt: Date;
}

const HeaderCategorySchema: Schema = new Schema(
    {
        name: { type: String, required: true },
        iconLibrary: { type: String, required: true },
        iconName: { type: String, required: true },
        image: { type: String, trim: true, default: "" },
        taxId: { type: mongoose.Schema.Types.ObjectId, ref: "Tax", default: null },
        slug: { type: String, required: true, unique: true },
        relatedCategory: { type: String, required: false },
        order: { type: Number, default: 0 },
        status: { type: String, enum: ['Published', 'Unpublished'], default: 'Published' },
        returnWindowDays: { type: Number, min: 0, max: 365 },
        translations: { type: Schema.Types.Mixed, default: {} },
    },
    { timestamps: true }
);

const HeaderCategory = (mongoose.models.HeaderCategory as mongoose.Model<IHeaderCategory>) || mongoose.model<IHeaderCategory>('HeaderCategory', HeaderCategorySchema);
export default HeaderCategory;
