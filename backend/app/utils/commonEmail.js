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

const commonEmailWithReason = async (toEmail, subjectEmail, htmlEmail, cc = '', bcc = '', dynamic_attachment = "",filename = "") => {
    try {
        const { transport, smtpUsername } = getTransporter();


        // Mail options
        const mailOptions = {
            from: smtpUsername,
            to: toEmail,
            cc: cc,
            bcc: bcc,
            subject: subjectEmail,
            html: htmlEmail,
            // attachments: [
            //     {
            //         filename: filename,
            //         content: dynamic_attachment,
            //     },
            // ],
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

        const info = await transport.sendMail(mailOptions);
        console.log("✅ Mail sent successfully:", info.messageId);
        return { success: true, reason: null };
    } catch (error) {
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