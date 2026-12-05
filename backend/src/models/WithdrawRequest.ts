import mongoose, { Document, Schema } from 'mongoose';

export interface IWithdrawRequest extends Document {
    userId: mongoose.Types.ObjectId; // Generic user reference (seller or delivery boy)
    userType: 'SELLER' | 'DELIVERY_BOY' | 'CUSTOMER'; // Type of user (customers withdraw wallet refunds to their bank)
    amount: number;
    status: 'Pending' | 'Approved' | 'Processing' | 'Rejected' | 'Completed';
    razorpayPayoutId?: string; // RazorpayX payout id once a payout has been created
    payoutStatus?: string; // Last status reported by RazorpayX (queued, processing, processed, failed, reversed…)
    payoutFailureReason?: string;
    paymentMethod: 'Bank Transfer' | 'UPI';
    accountDetails: string;
    upiId?: string;
    remarks?: string;
    processedBy?: mongoose.Types.ObjectId; // Admin who processed the request
    processedAt?: Date; // When the request was processed
    transactionReference?: string; // Bank transaction reference after completion
    createdAt: Date;
    updatedAt: Date;
}

const WithdrawRequestSchema = new Schema<IWithdrawRequest>(
    {
        userId: {
            type: Schema.Types.ObjectId,
            refPath: 'userType',
            required: [true, 'User ID is required'],
        },
        userType: {
            type: String,
            enum: ['SELLER', 'DELIVERY_BOY', 'CUSTOMER'],
            required: [true, 'User type is required'],
        },
        amount: {
            type: Number,
            required: [true, 'Amount is required'],
            min: [1, 'Minimum withdrawal amount is 1'],
        },
        status: {
            type: String,
            enum: ['Pending', 'Approved', 'Processing', 'Rejected', 'Completed'],
            default: 'Pending',
        },
        razorpayPayoutId: { type: String, trim: true, index: true, sparse: true },
        payoutStatus: { type: String, trim: true },
        payoutFailureReason: { type: String, trim: true },
        paymentMethod: {
            type: String,
            enum: ['Bank Transfer', 'UPI'],
            required: [true, 'Payment method is required'],
        },
        accountDetails: {
            type: String,
            required: [true, 'Account details are required'],
            trim: true,
        },
        upiId: {
            type: String,
            trim: true,
        },
        remarks: {
            type: String,
            trim: true,
        },
        processedBy: {
            type: Schema.Types.ObjectId,
            ref: 'Admin',
        },
        processedAt: {
            type: Date,
        },
        transactionReference: {
            type: String,
            trim: true,
        },
    },
    {
        timestamps: true,
    }
);

WithdrawRequestSchema.index({ userId: 1, userType: 1 });
WithdrawRequestSchema.index({ status: 1 });
WithdrawRequestSchema.index({ createdAt: -1 });

const WithdrawRequest = mongoose.models.WithdrawRequest || mongoose.model<IWithdrawRequest>('WithdrawRequest', WithdrawRequestSchema);

export default WithdrawRequest;
