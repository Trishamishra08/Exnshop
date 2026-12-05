import admin from 'firebase-admin';
import path from 'path';

// Initialize Firebase Admin SDK
let firebaseInitialized = false;

export function initializeFirebaseAdmin() {
    if (firebaseInitialized) {
        return;
    }

    try {
        let credential;

        // Check if Firebase credentials are provided via environment variables (production)
        const envCredentials = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_CREDENTIALS;
        if (envCredentials) {
            console.log('🔧 Using Firebase credentials from environment variable (production mode)');
            // Handle potential double quoting or escaping issues if they arise, but standard JSON.parse should work for valid JSON string
            const serviceAccount = JSON.parse(envCredentials);
            credential = admin.credential.cert(serviceAccount);
        }
        // Fall back to service account file (development)
        else {
            console.log('🔧 Using Firebase credentials from file (development mode)');
            // Use path.resolve to get absolute path from project root
            const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
                path.resolve(process.cwd(), 'config', 'firebase-service-account.json');

            console.log(`📂 Looking for service account at: ${serviceAccountPath}`);
            const serviceAccount = require(serviceAccountPath);
            credential = admin.credential.cert(serviceAccount);
        }

        admin.initializeApp({
            credential: credential
        });

        firebaseInitialized = true;
        console.log('✅ Firebase Admin SDK initialized successfully');
    } catch (error: any) {
        console.error('❌ Failed to initialize Firebase Admin SDK:', error.message);
        console.log('⚠️  Push notifications will not work until Firebase is properly configured');
    }
}

/**
 * Send push notification to multiple FCM tokens
 * @param tokens - Array of FCM tokens
 * @param payload - Notification payload
 */
export async function sendPushNotification(
    tokens: string[],
    payload: {
        title: string;
        body: string;
        data?: { [key: string]: string };
        icon?: string;
    }
): Promise<any> {
    if (!firebaseInitialized) {
        console.warn('Firebase Admin not initialized. Skipping notification send.');
        return {
            successCount: 0,
            failureCount: tokens.length,
            responses: []
        };
    }

    try {
        if (!tokens || tokens.length === 0) {
            console.log('No tokens provided for notification');
            return {
                successCount: 0,
                failureCount: 0,
                responses: []
            };
        }

        const logoIcon = payload.icon || '/logo192.png';
        const serverUrl = process.env.SERVER_URL || process.env.FRONTEND_URL || 'https://exnshop.in';
        const absoluteLogoUrl = (logoIcon.startsWith('http://') || logoIcon.startsWith('https://'))
            ? logoIcon
            : `${serverUrl.replace(/\/$/, '')}${logoIcon.startsWith('/') ? '' : '/'}${logoIcon}`;

        const message: admin.messaging.MulticastMessage = {
            notification: {
                title: payload.title,
                body: payload.body,
                ...(absoluteLogoUrl.startsWith('http') && { imageUrl: absoluteLogoUrl }),
            },
            webpush: {
                headers: {
                    Urgency: 'high'
                },
                notification: {
                    title: payload.title,
                    body: payload.body,
                    icon: logoIcon,
                    badge: logoIcon,
                    requireInteraction: true,
                    vibrate: [200, 100, 200, 100, 200, 100, 400],
                },
                fcmOptions: {
                    link: payload.data?.link || '/'
                }
            },
            android: {
                priority: 'high',
                notification: {
                    title: payload.title,
                    body: payload.body,
                    color: '#059669',
                    sound: 'default',
                    defaultSound: true,
                    defaultVibrateTimings: true,
                    notificationCount: 1,
                    channelId: 'exnshop_orders',
                }
            },
            data: {
                ...(payload.data || {}),
                icon: logoIcon
            },
            tokens: tokens
        };

        const response = await admin.messaging().sendEachForMulticast(message);

        if (process.env.NODE_ENV !== "production") {
            console.log(`[FCM] Sent notification "${payload.title}": ${response.successCount} succeeded, ${response.failureCount} failed out of ${tokens.length} tokens.`);
        }

        // Log individual failures with masked tokens (suppress expected NotRegistered errors in production)
        if (response.failureCount > 0) {
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    const errorCode = (resp.error as any)?.code || (resp.error as any)?.message || '';
                    const isStaleToken = errorCode.includes('registration-token-not-registered') ||
                        errorCode.includes('invalid-registration-token') ||
                        errorCode.includes('NotRegistered');

                    if (!isStaleToken || process.env.NODE_ENV !== "production") {
                        const rawTok = tokens[idx] || '';
                        const maskedTok = rawTok.length > 10 ? `${rawTok.substring(0, 5)}...${rawTok.substring(rawTok.length - 4)}` : 'masked';
                        if (isStaleToken) {
                            console.log(`[FCM] Stale token detected [${maskedTok}] - queued for cleanup.`);
                        } else {
                            console.error(`[FCM] Token failure [${maskedTok}]:`, errorCode);
                        }
                    }
                }
            });
        }

        return response;
    } catch (error: any) {
        console.error('❌ Error sending push notification:', error.message);
        throw error;
    }
}

/**
 * Send notification to a specific user by fetching their tokens from database
 * @param userId - User ID
 * @param userType - Type of user (Customer, Admin, Seller, Delivery)
 * @param payload - Notification payload
 * @param includeMobile - Whether to include mobile tokens
 */
export async function sendNotificationToUser(
    userId: string,
    userType: 'Customer' | 'Admin' | 'Seller' | 'Delivery',
    payload: {
        title: string;
        body: string;
        data?: { [key: string]: string };
        icon?: string;
    },
    includeMobile: boolean = true
): Promise<any> {
    try {
        // Dynamically import the appropriate model
        let UserModel: any;
        switch (userType) {
            case 'Customer':
                UserModel = (await import('../models/Customer')).default;
                break;
            case 'Admin':
                UserModel = (await import('../models/Admin')).default;
                break;
            case 'Seller':
                UserModel = (await import('../models/Seller')).default;
                break;
            case 'Delivery':
                UserModel = (await import('../models/Delivery')).default;
                break;
            default:
                throw new Error(`Invalid user type: ${userType}`);
        }

        const user = await UserModel.findById(userId).exec();

        if (!user) {
            throw new Error(`User not found: ${userId}`);
        }

        // Collect tokens
        let tokens: string[] = [];

        if (user.fcmTokens && user.fcmTokens.length > 0) {
            tokens = [...tokens, ...user.fcmTokens];
        }

        if (includeMobile && user.fcmTokenMobile && user.fcmTokenMobile.length > 0) {
            tokens = [...tokens, ...user.fcmTokenMobile];
        }

        // Remove duplicates
        const uniqueTokens = [...new Set(tokens)];

        const maskedTokenSample = uniqueTokens.map((t) => (t.length > 10 ? `${t.substring(0, 5)}...${t.substring(t.length - 4)}` : 'masked')).join(', ');
        console.log(`[FCM DEBUG]
Panel: ${userType}
User ID: ${userId}
Token Present: ${uniqueTokens.length > 0}
Token Count: ${uniqueTokens.length}
Tokens Sample: [${maskedTokenSample}]
Notification Type: ${payload.data?.type || 'Info'}
Order ID: ${payload.data?.orderId || 'N/A'}
Title: ${payload.title}
Firebase Send Started...`);

        // Send notification
        const response = await sendPushNotification(uniqueTokens, payload);
        console.log(`[FCM DEBUG] Firebase Send Result: success=${response?.successCount || 0}, failure=${response?.failureCount || 0}`);

        // Clean up invalid tokens
        if (response.failureCount > 0) {
            const invalidTokens: string[] = [];
            response.responses.forEach((resp: any, idx: number) => {
                if (!resp.success && uniqueTokens[idx]) {
                    const errorCode = (resp.error as any)?.code || (resp.error as any)?.message || '';
                    if (errorCode.includes('invalid-registration-token') ||
                        errorCode.includes('registration-token-not-registered') ||
                        errorCode.includes('invalid-argument') ||
                        errorCode.includes('NotRegistered')) {
                        invalidTokens.push(uniqueTokens[idx]);
                    }
                }
            });

            // Remove invalid tokens from database
            if (invalidTokens.length > 0) {
                console.log(`Removing ${invalidTokens.length} invalid token(s) from database`);
                user.fcmTokens = user.fcmTokens?.filter((t: string) => !invalidTokens.includes(t)) || [];
                user.fcmTokenMobile = user.fcmTokenMobile?.filter((t: string) => !invalidTokens.includes(t)) || [];
                await user.save();
            }
        }

        return response;
    } catch (error: any) {
        console.error('❌ Error sending notification to user:', error.message);
        // Don't throw - notifications are non-critical
        return undefined;
    }
}

export default admin;
