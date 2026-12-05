import { Request, Response } from 'express';
import WithdrawRequest from '../../../models/WithdrawRequest';
import { debitWallet } from '../../../services/walletManagementService';
import mongoose from 'mongoose';
import PlatformWallet from '../../../models/PlatformWallet';
import Seller from '../../../models/Seller';
import { payoutBlockReason } from '../../../services/sellerOnboardingService';

/**
 * Get all withdrawal requests
 */
export const getAllWithdrawals = async (req: Request, res: Response) => {
    try {
        const { status, userType, page = 1, limit = 20 } = req.query;

        const query: any = {};
        if (status) query.status = status;
        if (userType) query.userType = userType;

        const skip = (Number(page) - 1) * Number(limit);

        const requests = await WithdrawRequest.find(query)
            .populate('userId', 'sellerName storeName name email mobile phone accountNumber bankName ifsc ifscCode upiId bankDetails')
            .populate('processedBy', 'name email')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(Number(limit));

        const total = await WithdrawRequest.countDocuments(query);

        const { razorpayPayoutsConfigured } = await import('../../../services/razorpayPayoutService');

        return res.status(200).json({
            success: true,
            data: {
                requests,
                razorpayPayoutsEnabled: razorpayPayoutsConfigured(),
                pagination: {
                    page: Number(page),
                    limit: Number(limit),
                    total,
                    pages: Math.ceil(total / Number(limit)),
                },
            },
        });
    } catch (error: any) {
        console.error('Error getting withdrawal requests:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to get withdrawal requests',
        });
    }
};

/**
 * Pay an approved withdrawal to the user's bank/UPI through RazorpayX.
 */
export const payWithdrawalViaRazorpayX = async (req: Request, res: Response) => {
    try {
        const { payWithdrawalViaRazorpay } = await import('../../../services/razorpayPayoutService');
        const result = await payWithdrawalViaRazorpay(req.params.id, (req as any).user!.userId);
        return res.status(result.success ? 200 : 400).json(result);
    } catch (error: any) {
        console.error('Error paying withdrawal via Razorpay:', error);
        return res.status(500).json({ success: false, message: error.message || 'Failed to pay withdrawal' });
    }
};

/**
 * Approve withdrawal request
 */
export const approveWithdrawal = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const adminId = (req as any).user!.userId;

        const request = await WithdrawRequest.findById(id);
        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found',
            });
        }

        if (request.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: `Cannot approve ${request.status.toLowerCase()} request`,
            });
        }

        if (request.userType === 'SELLER') {
            const seller = await Seller.findById(request.userId);
            const blocked = seller ? payoutBlockReason(seller, (request as any).paymentMethod) : 'Seller not found';
            if (blocked) {
                return res.status(400).json({ success: false, message: `Cannot approve payout: ${blocked}` });
            }
        }

        request.status = 'Approved';
        request.processedBy = new mongoose.Types.ObjectId(adminId);
        request.processedAt = new Date();
        await request.save();

        // Notify Seller (safely wrapped in try/catch with idempotency check)
        try {
            const batchKey = `${request._id}_APPROVED`;
            const Notification = (await import('../../../models/Notification')).default;
            const existingNotif = await Notification.findOne({ broadcastBatchId: batchKey });

            if (!existingNotif) {
                const { sendNotification } = await import('../../../services/notificationService');
                const recipientType = request.userType === 'SELLER' ? 'Seller' : request.userType === 'CUSTOMER' ? 'Customer' : 'Delivery';
                const formattedAmount = `₹${request.amount.toLocaleString('en-IN')}`;

                await sendNotification(
                    recipientType,
                    request.userId.toString(),
                    'Withdrawal Approved',
                    `Your withdrawal request of ${formattedAmount} has been approved and is being processed.`,
                    {
                        type: 'Success',
                        link: recipientType === 'Seller' ? '/seller/wallet' : recipientType === 'Customer' ? '/account/wallet' : '/delivery/wallet',
                        priority: 'High',
                        broadcastBatchId: batchKey,
                        data: {
                            withdrawalId: request._id.toString(),
                            amount: request.amount.toString(),
                            paymentMethod: request.paymentMethod,
                            status: 'Approved',
                        },
                    }
                );
            }
        } catch (notifErr) {
            console.error('Warning: Failed to dispatch Approved withdrawal notification:', notifErr);
        }

        return res.status(200).json({
            success: true,
            message: 'Withdrawal request approved successfully',
            data: request,
        });
    } catch (error: any) {
        console.error('Error approving withdrawal:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to approve withdrawal',
        });
    }
};

/**
 * Reject withdrawal request
 */
export const rejectWithdrawal = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { remarks } = req.body;
        const adminId = (req as any).user!.userId;

        const request = await WithdrawRequest.findById(id);
        if (!request) {
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found',
            });
        }

        if (request.status !== 'Pending') {
            return res.status(400).json({
                success: false,
                message: `Cannot reject ${request.status.toLowerCase()} request`,
            });
        }

        request.status = 'Rejected';
        request.processedBy = new mongoose.Types.ObjectId(adminId);
        request.processedAt = new Date();
        if (remarks) request.remarks = remarks;
        await request.save();

        // Notify Seller (safely wrapped in try/catch with idempotency check)
        try {
            const batchKey = `${request._id}_REJECTED`;
            const Notification = (await import('../../../models/Notification')).default;
            const existingNotif = await Notification.findOne({ broadcastBatchId: batchKey });

            if (!existingNotif) {
                const { sendNotification } = await import('../../../services/notificationService');
                const recipientType = request.userType === 'SELLER' ? 'Seller' : request.userType === 'CUSTOMER' ? 'Customer' : 'Delivery';
                const formattedAmount = `₹${request.amount.toLocaleString('en-IN')}`;
                let message = `Your withdrawal request of ${formattedAmount} has been rejected.`;
                if (remarks && remarks.trim()) {
                    message += ` Reason: ${remarks.trim()}`;
                }

                await sendNotification(
                    recipientType,
                    request.userId.toString(),
                    'Withdrawal Rejected',
                    message,
                    {
                        type: 'Warning',
                        link: recipientType === 'Seller' ? '/seller/wallet' : recipientType === 'Customer' ? '/account/wallet' : '/delivery/wallet',
                        priority: 'High',
                        broadcastBatchId: batchKey,
                        data: {
                            withdrawalId: request._id.toString(),
                            amount: request.amount.toString(),
                            paymentMethod: request.paymentMethod,
                            status: 'Rejected',
                            ...(remarks ? { remarks } : {}),
                        },
                    }
                );
            }
        } catch (notifErr) {
            console.error('Warning: Failed to dispatch Rejected withdrawal notification:', notifErr);
        }

        return res.status(200).json({
            success: true,
            message: 'Withdrawal request rejected successfully',
            data: request,
        });
    } catch (error: any) {
        console.error('Error rejecting withdrawal:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to reject withdrawal',
        });
    }
};

/**
 * Complete withdrawal request
 */
export const completeWithdrawal = async (req: Request, res: Response) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const { id } = req.params;
        const { transactionReference } = req.body;
        const adminId = (req as any).user!.userId;

        if (!transactionReference) {
            return res.status(400).json({
                success: false,
                message: 'Transaction reference is required',
            });
        }

        const request = await WithdrawRequest.findById(id).session(session);
        if (!request) {
            await session.abortTransaction();
            return res.status(404).json({
                success: false,
                message: 'Withdrawal request not found',
            });
        }

        if (request.status !== 'Approved') {
            await session.abortTransaction();
            return res.status(400).json({
                success: false,
                message: 'Only approved requests can be completed',
            });
        }

        // Debit from wallet
        const debitResult = await debitWallet(
            request.userId.toString(),
            request.userType,
            request.amount,
            `Withdrawal completed - ${transactionReference}`,
            undefined,
            session
        );

        if (!debitResult.success) {
            await session.abortTransaction();
            return res.status(400).json(debitResult);
        }

        // Update Platform Wallet balance
        const platformWallet = await PlatformWallet.getWallet();
        platformWallet.currentPlatformBalance = Math.max(0, platformWallet.currentPlatformBalance - request.amount);
        // Also update the aggregate counters to keep them in sync if used
        if (request.userType === 'SELLER') {
            platformWallet.sellerPendingPayouts = Math.max(0, platformWallet.sellerPendingPayouts - request.amount);
        } else if (request.userType === 'DELIVERY_BOY') {
            platformWallet.deliveryBoyPendingPayouts = Math.max(0, platformWallet.deliveryBoyPendingPayouts - request.amount);
        }
        await platformWallet.save({ session });

        // Update request
        request.status = 'Completed';
        request.transactionReference = transactionReference;
        request.processedBy = new mongoose.Types.ObjectId(adminId);
        request.processedAt = new Date();
        await request.save({ session });

        await session.commitTransaction();

        // Notify Seller after transaction is committed (safely wrapped in try/catch)
        try {
            const batchKey = `${request._id}_COMPLETED`;
            const Notification = (await import('../../../models/Notification')).default;
            const existingNotif = await Notification.findOne({ broadcastBatchId: batchKey });

            if (!existingNotif) {
                const { sendNotification } = await import('../../../services/notificationService');
                const recipientType = request.userType === 'SELLER' ? 'Seller' : request.userType === 'CUSTOMER' ? 'Customer' : 'Delivery';
                const formattedAmount = `₹${request.amount.toLocaleString('en-IN')}`;

                let destinationText = 'your bank account.';
                if (request.paymentMethod === 'UPI') {
                    destinationText = 'your UPI ID.';
                }

                let message = `Your withdrawal of ${formattedAmount} has been successfully transferred to ${destinationText}`;
                if (transactionReference && transactionReference.trim()) {
                    message += ` Transaction Reference: ${transactionReference.trim()}`;
                }

                await sendNotification(
                    recipientType,
                    request.userId.toString(),
                    'Withdrawal Completed',
                    message,
                    {
                        type: 'Success',
                        link: recipientType === 'Seller' ? '/seller/wallet' : recipientType === 'Customer' ? '/account/wallet' : '/delivery/wallet',
                        priority: 'High',
                        broadcastBatchId: batchKey,
                        data: {
                            withdrawalId: request._id.toString(),
                            amount: request.amount.toString(),
                            paymentMethod: request.paymentMethod,
                            status: 'Completed',
                            ...(transactionReference ? { transactionReference } : {}),
                        },
                    }
                );
            }
        } catch (notifErr) {
            console.error('Warning: Failed to dispatch Completed withdrawal notification:', notifErr);
        }

        return res.status(200).json({
            success: true,
            message: 'Withdrawal completed successfully',
            data: request,
        });
    } catch (error: any) {
        await session.abortTransaction();
        console.error('Error completing withdrawal:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to complete withdrawal',
        });
    } finally {
        session.endSession();
    }
};
