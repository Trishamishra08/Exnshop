import React, { useEffect } from 'react';
import { createRazorpayOrder, verifyPayment } from '../services/api/paymentService';

interface RazorpayCheckoutProps {
    /** Single order id for an ordinary checkout, or multiple for a mixed
     *  Quick + E-commerce checkout — one Razorpay charge covers all of them. */
    orderId?: string;
    orderIds?: string[];
    amount: number;
    onSuccess: (paymentId: string) => void;
    onFailure: (error: string) => void;
    customerDetails: {
        name: string;
        email: string;
        phone: string;
    };
}

declare global {
    interface Window {
        Razorpay: any;
    }
}

const RazorpayCheckout: React.FC<RazorpayCheckoutProps> = ({
    orderId,
    orderIds,
    amount,
    onSuccess,
    onFailure,
    customerDetails,
}) => {
    const hasInitiatedRef = React.useRef(false);
    // Normalize to a list — the rest of this component always works with
    // `resolvedOrderIds`, so it behaves identically for the common single-order
    // case and transparently supports the mixed-checkout (two linked orders) case.
    const resolvedOrderIds = orderIds && orderIds.length > 0 ? orderIds : (orderId ? [orderId] : []);

    useEffect(() => {
        if (hasInitiatedRef.current) return;
        hasInitiatedRef.current = true;

        // Load Razorpay script if not already loaded
        const loadRazorpayScript = () => {
            return new Promise((resolve) => {
                const script = document.createElement('script');
                script.src = 'https://checkout.razorpay.com/v1/checkout.js';
                script.onload = () => resolve(true);
                script.onerror = () => resolve(false);
                document.body.appendChild(script);
            });
        };

        const initiatePayment = async () => {
            try {
                // Load Razorpay script
                const scriptLoaded = await loadRazorpayScript();
                if (!scriptLoaded) {
                    onFailure('Failed to load Razorpay SDK');
                    return;
                }

                // Create Razorpay order
                const orderResponse = await createRazorpayOrder(resolvedOrderIds.length > 1 ? resolvedOrderIds : resolvedOrderIds[0]);

                if (!orderResponse.success) {
                    onFailure(orderResponse.message || 'Failed to create payment order');
                    return;
                }

                const { razorpayOrderId, razorpayKey, isMock } = orderResponse.data;

                // Handle mock/development fallback payment
                if (isMock || (razorpayOrderId && razorpayOrderId.startsWith('order_mock_'))) {
                    console.log('⚡ Mock Razorpay mode active. Auto-verifying test payment...');
                    const mockPaymentId = `pay_mock_${Date.now()}`;
                    const mockSignature = `sig_mock_${Date.now()}`;

                    const verificationResponse = await verifyPayment({
                        orderIds: resolvedOrderIds,
                        razorpayOrderId,
                        razorpayPaymentId: mockPaymentId,
                        razorpaySignature: mockSignature,
                    });

                    if (verificationResponse.success) {
                        onSuccess(mockPaymentId);
                    } else {
                        onFailure(verificationResponse.message || 'Payment verification failed');
                    }
                    return;
                }

                // Razorpay options
                const options = {
                    key: razorpayKey, // Get key from backend response
                    amount: amount * 100, // Amount in paise
                    currency: 'INR',
                    name: 'Exnshop',
                    description: resolvedOrderIds.length > 1
                        ? `Orders #${resolvedOrderIds.join(', #')}`
                        : `Order #${resolvedOrderIds[0]}`,
                    order_id: razorpayOrderId,
                    prefill: {
                        name: customerDetails.name,
                        email: customerDetails.email,
                        contact: customerDetails.phone,
                    },
                    theme: {
                        color: '#0056FF',
                    },
                    handler: async function (response: any) {
                        try {
                            // Verify payment with backend
                            const verificationResponse = await verifyPayment({
                                orderIds: resolvedOrderIds,
                                razorpayOrderId: response.razorpay_order_id,
                                razorpayPaymentId: response.razorpay_payment_id,
                                razorpaySignature: response.razorpay_signature,
                            });

                            if (verificationResponse.success) {
                                onSuccess(response.razorpay_payment_id);
                            } else {
                                onFailure(verificationResponse.message || 'Payment verification failed');
                            }
                        } catch (error: any) {
                            console.error('Payment verification error:', error);
                            onFailure(error.response?.data?.message || 'Payment verification failed');
                        }
                    },
                    modal: {
                        ondismiss: function () {
                            onFailure('Payment cancelled by user');
                        },
                    },
                };

                const razorpay = new window.Razorpay(options);
                razorpay.open();
            } catch (error: any) {
                console.error('Payment initiation error:', error);
                onFailure(error.response?.data?.message || 'Failed to initiate payment');
            }
        };

        initiatePayment();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orderId, orderIds, amount, customerDetails, onSuccess, onFailure]);

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-8 max-w-md w-full mx-4">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
                    <h3 className="text-lg font-semibold mb-2">Initiating Payment...</h3>
                    <p className="text-gray-600">Please wait while we redirect you to the payment gateway</p>
                </div>
            </div>
        </div>
    );
};

export default RazorpayCheckout;
