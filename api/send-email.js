// api/send-email.js
export default async function handler(req, res) {
    // Sirf POST requests allow karein
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { name, email, phone, message, type } = req.body;

    try {
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.RESEND_API_KEY}`
            },
            body: JSON.stringify({
                // Yahan humne aapka verified domain use kiya hai
                from: 'Nexify Nova <info@nexifynova.co.uk>', 
                to: ['info@nexifynova.co.uk'], // Yahan aapka email address hai jahan notification aani hai
                subject: `New ${type} from ${name}`,
                html: `
                    <div style="font-family: Arial, sans-serif; padding: 20px; background: #f9f9f9;">
                        <h2 style="color: #d4a02b;">New ${type} Received</h2>
                        <p><strong>Name:</strong> ${name}</p>
                        <p><strong>Email:</strong> ${email}</p>
                        <p><strong>Phone:</strong> ${phone || 'N/A'}</p>
                        <p><strong>Details:</strong></p>
                        <div style="background: #fff; padding: 15px; border-left: 3px solid #d4a02b;">
                            ${message}
                        </div>
                    </div>
                `
            })
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.message);

        return res.status(200).json({ success: true, data });
    } catch (error) {
        console.error('Resend error:', error);
        return res.status(500).json({ error: error.message });
    }
}// api/send-email.js
export default async function handler(req, res) {
    // Sirf POST requests allow karein
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // Saare fields destructure karein (Contact, Career aur Order ke liye)
    const { 
        name, email, phone, message, type, 
        order_id, client_name, company_name, budget, offer, requirement 
    } = req.body;

    try {
        let subject = '';
        let htmlBody = '';

        // 1. Agar Naya Employee Order aaya hai
        if (type === 'New Employee Order') {
            subject = `New Order: ${order_id} from ${client_name}`;
            htmlBody = `
                <div style="font-family: Arial, sans-serif; padding: 20px; background: #f9f9f9; color: #333;">
                    <h2 style="color: #d4a02b;">🚀 New Order Received</h2>
                    <p><strong>Order ID:</strong> ${order_id}</p>
                    <p><strong>Client Name:</strong> ${client_name}</p>
                    <p><strong>Company:</strong> ${company_name || 'N/A'}</p>
                    <p><strong>Phone:</strong> ${phone || 'N/A'}</p>
                    <p><strong>Budget:</strong> ${budget} PKR</p>
                    <p><strong>Offer:</strong> ${offer} PKR</p>
                    <p><strong>Requirement Details:</strong></p>
                    <div style="background: #fff; padding: 15px; border-left: 3px solid #d4a02b; margin-top: 10px;">
                        ${requirement}
                    </div>
                    <br>
                    <p><a href="https://www.nexifynova.co.uk/#admin" style="background: #d4a02b; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Login to Admin Panel</a></p>
                </div>
            `;
        } 
        // 2. Agar Contact Form ya Job Application aayi hai
        else {
            subject = `New ${type} from ${name}`;
            htmlBody = `
                <div style="font-family: Arial, sans-serif; padding: 20px; background: #f9f9f9; color: #333;">
                    <h2 style="color: #d4a02b;">New ${type} Received</h2>
                    <p><strong>Name:</strong> ${name}</p>
                    <p><strong>Email:</strong> ${email}</p>
                    <p><strong>Phone:</strong> ${phone || 'N/A'}</p>
                    <p><strong>Details:</strong></p>
                    <div style="background: #fff; padding: 15px; border-left: 3px solid #d4a02b;">
                        ${message}
                    </div>
                </div>
            `;
        }

        // Resend API ko call karein
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.RESEND_API_KEY}`
            },
            body: JSON.stringify({
                from: 'Nexify Nova <info@nexifynova.co.uk>', 
                to: ['info@nexifynova.co.uk'], // Aapka admin email
                subject: subject,
                html: htmlBody
            })
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.message);

        return res.status(200).json({ success: true, data });
    } catch (error) {
        console.error('Resend error:', error);
        return res.status(500).json({ error: error.message });
    }
}