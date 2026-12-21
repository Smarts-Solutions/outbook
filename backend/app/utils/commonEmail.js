let nodemailer = require("nodemailer");

let sharedTransport = null;
let sharedTransportKey = null;

const getTransporter = () => {
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = process.env.SMTP_PORT;
    const smtpUsername = process.env.SMTP_USERNAME;
    const smtpPassword = process.env.SMTP_PASSWORD;

    const configKey = `${smtpHost}:${smtpPort}:${smtpUsername}:${smtpPassword}`;
    if (sharedTransport && sharedTransportKey === configKey) {
        return { transport: sharedTransport, smtpUsername };
    }

    if (sharedTransport) {
        sharedTransport.close();
    }

    sharedTransport = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: false, // STARTTLS
        pool: true,
        maxConnections: 2, // Stay under Outlook/M365's 3-concurrent-connection limit
        maxMessages: 100,
        auth: {
            user: smtpUsername,
            pass: smtpPassword,
        },
        tls: {
            rejectUnauthorized: false,
        },
    });
    sharedTransportKey = configKey;

    return { transport: sharedTransport, smtpUsername };
};

const resetTransporter = () => {
    if (sharedTransport) {
        try {
            sharedTransport.close();
        } catch (err) {
            // ignore close errors on stale connections
        }
        sharedTransport = null;
        sharedTransportKey = null;
    }
};

const isStaleConnectionError = (error) => {
    const responseCode = error?.responseCode;
    const code = error?.code;
    const msg = `${error?.response || ""} ${error?.message || ""}`.toLowerCase();
    return (
        responseCode === 421 ||
        msg.includes("421 4.4.1") ||
        msg.includes("connection timed out") ||
        msg.includes("connection closed") ||
        code === "ECONNECTION" ||
        code === "ECONNRESET" ||
        code === "ETIMEDOUT" ||
        code === "ESOCKET"
    );
};

const commonEmailWithReason = async (toEmail, subjectEmail, htmlEmail, cc = '', bcc = '', dynamic_attachment = "",filename = "") => {
    // Mail options
    const mailOptions = {
        to: toEmail,
        cc: cc,
        bcc: bcc,
        subject: subjectEmail,
        html: htmlEmail,
    };

    // Add attachment only if exists
    if (dynamic_attachment && filename) {
        mailOptions.attachments = [
            {
                filename: filename,
                content: dynamic_attachment,
            },
        ];
    }

    const attemptSend = async () => {
        const { transport, smtpUsername } = getTransporter();
        return transport.sendMail({
            from: smtpUsername,
            ...mailOptions,
        });
    };

    try {
        const info = await attemptSend();
        console.log("✅ Mail sent successfully:", info.messageId);
        return { success: true, reason: null };
    } catch (error) {
        if (isStaleConnectionError(error)) {
            console.warn("⚠️ SMTP connection timed out/closed. Resetting transporter and retrying once...");
            resetTransporter();
            try {
                const retryInfo = await attemptSend();
                console.log("✅ Mail sent successfully on retry:", retryInfo.messageId);
                return { success: true, reason: null };
            } catch (retryError) {
                console.error("❌ Error sending email after retry:", retryError);
                const reason = retryError?.response || retryError?.message || String(retryError);
                return { success: false, reason };
            }
        }

        console.error("❌ Error sending email:", error);
        const reason = error?.response || error?.message || String(error);
        return { success: false, reason };
    }
};

const commonEmail = async (toEmail, subjectEmail, htmlEmail, cc = '', bcc = '', dynamic_attachment = "", filename = "") => {
    const result = await commonEmailWithReason(toEmail, subjectEmail, htmlEmail, cc, bcc, dynamic_attachment, filename);
    return result.success;
};

module.exports = { commonEmail, commonEmailWithReason };