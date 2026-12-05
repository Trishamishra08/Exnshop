import nodemailer from "nodemailer";

// A fresh SMTP connection (DNS + TCP + TLS + auth handshake) adds a few
// real seconds to every single send when created per-call — reuse one
// pooled transporter instead, so a send right after another (e.g. a user
// hitting "Resend") goes out over an already-open connection.
let cachedTransporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === "true", // false for port 587
      auth: {
        user: process.env.SMTP_USER || "",
        pass: process.env.SMTP_PASS || "",
      },
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
    });
  }
  return cachedTransporter;
}

export interface ISupportEmailPayload {
  name: string;
  email: string;
  subject: string;
  message: string;
  customerId?: string;
  submittedAt?: Date;
}

export async function sendSupportEmail(payload: ISupportEmailPayload): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const transporter = getTransporter();

    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || 'Exnshop'}" <${process.env.MAIL_FROM || process.env.SMTP_USER}>`,
      to: process.env.SUPPORT_EMAIL || process.env.SMTP_USER,
      replyTo: payload.email,
      subject: `[Exnshop Support] ${payload.subject}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #16a34a; color: #ffffff; padding: 16px 24px;">
            <h2 style="margin: 0; font-size: 20px;">Exnshop</h2>
            <p style="margin: 4px 0 0 0; font-size: 14px; opacity: 0.9;">Customer Support Request</p>
          </div>
          <div style="padding: 24px; background-color: #ffffff;">
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 14px; width: 140px; font-weight: bold;">Customer Name:</td>
                <td style="padding: 8px 0; color: #111; font-size: 14px;">${escapeHtml(payload.name)}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 14px; font-weight: bold;">Customer Email:</td>
                <td style="padding: 8px 0; color: #111; font-size: 14px;"><a href="mailto:${escapeHtml(payload.email)}" style="color: #2563eb; text-decoration: none;">${escapeHtml(payload.email)}</a></td>
              </tr>
              ${payload.customerId ? `
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 14px; font-weight: bold;">Customer ID:</td>
                <td style="padding: 8px 0; color: #111; font-size: 14px; font-family: monospace;">${escapeHtml(payload.customerId)}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 14px; font-weight: bold;">Subject:</td>
                <td style="padding: 8px 0; color: #111; font-size: 14px; font-weight: bold;">${escapeHtml(payload.subject)}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #666; font-size: 14px; font-weight: bold;">Submitted At:</td>
                <td style="padding: 8px 0; color: #111; font-size: 14px;">${(payload.submittedAt || new Date()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
              </tr>
            </table>

            <div style="border-top: 1px solid #eee; margin-top: 16px; padding-top: 16px;">
              <h4 style="margin: 0 0 8px 0; color: #444; font-size: 14px;">Message:</h4>
              <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 16px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; color: #1f2937;">
${escapeHtml(payload.message)}
              </div>
            </div>
          </div>
          <div style="background-color: #f3f4f6; color: #6b7280; padding: 12px 24px; font-size: 12px; text-align: center; border-top: 1px solid #e5e7eb;">
            This message was submitted through the Exnshop customer application support form.
          </div>
        </div>
      `,
      text: `
Exnshop - Customer Support Request
------------------------------------------------
Customer Name: ${payload.name}
Customer Email: ${payload.email}
${payload.customerId ? `Customer ID: ${payload.customerId}\n` : ''}
Subject: ${payload.subject}
Submitted At: ${(payload.submittedAt || new Date()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}

Message:
${payload.message}

------------------------------------------------
This message was submitted through the Exnshop customer application.
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    console.log(`[EMAIL SERVICE] Support email sent successfully. Message ID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[EMAIL SERVICE ERROR] Failed to send support email:", error);
    return { success: false, error: error.message || "Failed to send email" };
  }
}

/**
 * Seller onboarding / account status update email.
 */
export async function sendSellerStatusEmail(
  to: string,
  title: string,
  message: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await getTransporter().sendMail({
      from: `"${process.env.MAIL_FROM_NAME || "Exnshop"}" <${process.env.MAIL_FROM || process.env.SMTP_USER}>`,
      to,
      subject: `[Exnshop Seller] ${title}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #0d9488; color: #ffffff; padding: 16px 24px;">
            <h2 style="margin: 0; font-size: 20px;">Exnshop Seller</h2>
          </div>
          <div style="padding: 24px; background-color: #ffffff;">
            <h3 style="margin: 0 0 12px 0; font-size: 16px;">${escapeHtml(title)}</h3>
            <p style="margin: 0; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(message)}</p>
          </div>
        </div>
      `,
      text: `${title}\n\n${message}`,
    });
    return { success: true };
  } catch (error: any) {
    console.error("[EMAIL SERVICE ERROR] Failed to send seller status email:", error?.message);
    return { success: false, error: error?.message };
  }
}

/**
 * Send a 6-digit email verification code — used for Seller (and reusable for
 * any user type later) email verification during Phase 1 profile setup.
 */
export async function sendVerificationCodeEmail(
  toEmail: string,
  recipientName: string,
  code: string
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const transporter = getTransporter();

    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || "Exnshop"}" <${process.env.MAIL_FROM || process.env.SMTP_USER}>`,
      to: toEmail,
      subject: "Verify your email address",
      html: `
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 480px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #0d9488; color: #ffffff; padding: 16px 24px;">
            <h2 style="margin: 0; font-size: 20px;">Exnshop</h2>
          </div>
          <div style="padding: 24px; background-color: #ffffff;">
            <p style="font-size: 14px; color: #333;">Hi ${escapeHtml(recipientName)},</p>
            <p style="font-size: 14px; color: #333;">Use the code below to verify your email address. It expires in 10 minutes.</p>
            <div style="text-align: center; margin: 24px 0;">
              <span style="display: inline-block; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #0d9488; background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 12px 24px;">${code}</span>
            </div>
            <p style="font-size: 12px; color: #888;">If you didn't request this, you can safely ignore this email.</p>
          </div>
        </div>
      `,
      text: `Your Exnshop email verification code is: ${code} (expires in 10 minutes)`,
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[EMAIL SERVICE ERROR] Failed to send verification email:", error);
    return { success: false, error: error.message || "Failed to send email" };
  }
}

export type OtpUserType = "Customer" | "Seller" | "Delivery" | "Admin";
export type OtpPurpose = "login" | "register";

const OTP_EMAIL_COPY: Record<OtpUserType, Record<OtpPurpose, { subject: string; heading: string; intro: string }>> = {
  Customer: {
    register: {
      subject: "Your Exnshop verification code",
      heading: "Exnshop",
      intro: "Use the code below to verify your email and create your Exnshop account.",
    },
    login: {
      subject: "Your Exnshop login code",
      heading: "Exnshop",
      intro: "Use the code below to log in to your Exnshop account.",
    },
  },
  Seller: {
    register: {
      subject: "Your Exnshop Seller verification code",
      heading: "Exnshop Seller Portal",
      intro: "Use the code below to verify your email for your Exnshop Seller account.",
    },
    login: {
      subject: "Your Exnshop Seller login code",
      heading: "Exnshop Seller Portal",
      intro: "Use the code below to log in to your Exnshop Seller account.",
    },
  },
  Delivery: {
    register: {
      subject: "Your Exnshop Delivery Partner verification code",
      heading: "Exnshop Delivery Partners",
      intro: "Use the code below to verify your email for your Exnshop Delivery Partner account.",
    },
    login: {
      subject: "Your Exnshop Delivery Partner login code",
      heading: "Exnshop Delivery Partners",
      intro: "Use the code below to log in to your Exnshop Delivery Partner account.",
    },
  },
  Admin: {
    register: {
      subject: "Your Exnshop Admin verification code",
      heading: "Exnshop Admin",
      intro: "Use the code below to verify your email for your Exnshop Admin account.",
    },
    login: {
      subject: "Your Exnshop Admin login code",
      heading: "Exnshop Admin",
      intro: "Use the code below to log in to your Exnshop Admin account.",
    },
  },
};

/**
 * Send a 6-digit login/registration OTP, with the subject line and wording
 * tailored to which panel (Customer/Seller/Delivery/Admin) and which moment
 * (first-time registration vs a regular login) it's for.
 */
export async function sendOtpEmail(
  toEmail: string,
  recipientName: string,
  code: string,
  userType: OtpUserType,
  purpose: OtpPurpose
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const transporter = getTransporter();
    const copy = OTP_EMAIL_COPY[userType]?.[purpose] || OTP_EMAIL_COPY.Customer[purpose] || OTP_EMAIL_COPY.Customer.login;

    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || "Exnshop"}" <${process.env.MAIL_FROM || process.env.SMTP_USER}>`,
      to: toEmail,
      replyTo: process.env.SUPPORT_EMAIL || process.env.MAIL_FROM || process.env.SMTP_USER,
      // Transactional-mail headers: tell mail filters this is an automatic one-to-one message, not bulk.
      headers: {
        "Auto-Submitted": "auto-generated",
        "X-Auto-Response-Suppress": "All",
        Precedence: "transactional",
      },
      subject: copy.subject,
      html: `
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 480px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #0d9488; color: #ffffff; padding: 16px 24px;">
            <h2 style="margin: 0; font-size: 20px;">${escapeHtml(copy.heading)}</h2>
          </div>
          <div style="padding: 24px; background-color: #ffffff;">
            <p style="font-size: 14px; color: #333;">Hi ${escapeHtml(recipientName)},</p>
            <p style="font-size: 14px; color: #333;">${escapeHtml(copy.intro)} It expires in 10 minutes.</p>
            <div style="text-align: center; margin: 24px 0;">
              <span style="display: inline-block; font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #0d9488; background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 8px; padding: 12px 24px;">${code}</span>
            </div>
            <p style="font-size: 12px; color: #888;">If you didn't request this, you can safely ignore this email.</p>
          </div>
        </div>
      `,
      text: `Hi ${recipientName},\n\n${copy.intro}\n\nYour verification code: ${code}\n\nIt expires in 10 minutes. Do not share this code with anyone.\nIf you didn't request this, you can safely ignore this email.\n\n— Exnshop`,
    };

    const fromAddr = (process.env.MAIL_FROM || process.env.SMTP_USER || "").toLowerCase();
    const authUser = (process.env.SMTP_USER || "").toLowerCase();
    if (fromAddr.includes("@") && authUser.includes("@")) {
      const fd = fromAddr.split("@")[1];
      const ad = authUser.split("@")[1];
      if (fd !== ad) console.warn(`[EMAIL] MAIL_FROM domain (${fd}) differs from SMTP_USER domain (${ad}); this commonly sends OTPs to spam. Use a From address on the domain the SMTP service is verified for (SPF/DKIM).`);
    }

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error("[EMAIL SERVICE ERROR] Failed to send OTP email:", error);
    return { success: false, error: error.message || "Failed to send email" };
  }
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** Customer-facing ticket update (created / replied / escalated / resolved). */
export async function sendTicketEmail(
  to: string,
  ticketNumber: string,
  title: string,
  message: string,
  link?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await getTransporter().sendMail({
      from: `"${process.env.MAIL_FROM_NAME || "Exnshop"}" <${process.env.MAIL_FROM || process.env.SMTP_USER}>`,
      to,
      subject: `[Exnshop Support] ${ticketNumber}: ${title}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #16a34a; color: #ffffff; padding: 16px 24px;">
            <h2 style="margin: 0; font-size: 20px;">Exnshop Support</h2>
            <p style="margin: 4px 0 0 0; font-size: 13px; opacity: .9;">Ticket ${escapeHtml(ticketNumber)}</p>
          </div>
          <div style="padding: 24px; background-color: #ffffff;">
            <h3 style="margin: 0 0 12px 0; font-size: 16px;">${escapeHtml(title)}</h3>
            <p style="margin: 0; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(message)}</p>
            ${link ? `<p style="margin: 20px 0 0 0;"><a href="${escapeHtml(link)}" style="background:#16a34a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;">Track your ticket</a></p>` : ""}
          </div>
        </div>
      `,
      text: `${ticketNumber} - ${title}\n\n${message}${link ? `\n\nTrack your ticket: ${link}` : ""}`,
    });
    return { success: true };
  } catch (error: any) {
    console.error("[EMAIL SERVICE ERROR] Failed to send ticket email:", error?.message);
    return { success: false, error: error?.message };
  }
}

/**
 * Sends a seller their report files (income statement, GST/TCS report) as attachments,
 * with the key figures in the body.
 */
export async function sendSellerReportEmail(
  to: string,
  payload: {
    storeName: string;
    periodLabel: string;
    lines: Array<[string, string]>;
    note?: string;
    attachments: Array<{ filename: string; content: Buffer; contentType: string }>;
  }
): Promise<{ success: boolean; error?: string }> {
  const rows = payload.lines
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#555;font-size:14px;">${escapeHtml(k)}</td><td style="padding:6px 0;text-align:right;font-size:14px;font-weight:bold;">${escapeHtml(v)}</td></tr>`
    )
    .join("");
  try {
    await getTransporter().sendMail({
      from: `"${process.env.MAIL_FROM_NAME || "Exnshop"}" <${process.env.MAIL_FROM || process.env.SMTP_USER}>`,
      to,
      subject: `[Exnshop Seller] Your report for ${payload.periodLabel}`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #0d9488; color: #ffffff; padding: 16px 24px;">
            <h2 style="margin: 0; font-size: 20px;">Exnshop Seller report</h2>
          </div>
          <div style="padding: 24px; background-color: #ffffff;">
            <p style="margin: 0 0 12px 0; font-size: 14px;">Hello ${escapeHtml(payload.storeName)},</p>
            <p style="margin: 0 0 16px 0; font-size: 14px;">Your report for <b>${escapeHtml(payload.periodLabel)}</b> is attached.</p>
            <table style="width:100%;border-collapse:collapse;">${rows}</table>
            ${payload.note ? `<p style="margin: 16px 0 0 0; font-size: 14px; white-space: pre-wrap;">${escapeHtml(payload.note)}</p>` : ""}
            <p style="margin: 16px 0 0 0; font-size: 12px; color: #777;">You can also download these reports any time from Seller panel &gt; Reports.</p>
          </div>
        </div>
      `,
      text: `Your Exnshop report for ${payload.periodLabel} is attached.\n\n${payload.lines.map(([k, v]) => `${k}: ${v}`).join("\n")}${payload.note ? `\n\n${payload.note}` : ""}`,
      attachments: payload.attachments,
    });
    return { success: true };
  } catch (error: any) {
    console.error("[EMAIL SERVICE ERROR] Failed to send seller report email:", error?.message);
    return { success: false, error: error?.message };
  }
}
