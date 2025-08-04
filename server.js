const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const dotenv = require('dotenv');
const supabase = require('./lib/supabaseClient');

dotenv.config();
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());

// Health check
app.get('/', (req, res) => res.send('✅ Paystack Webhook Server Running'));

// Webhook handler
app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.headers['x-paystack-signature'];
  const secret = process.env.PAYSTACK_SECRET;

  const hash = crypto.createHmac('sha512', secret).update(req.body).digest('hex');

  if (hash !== signature) {
    console.warn('⚠️ Invalid Paystack signature');
    return res.status(401).send('Invalid signature');
  }

  const event = JSON.parse(req.body);
  console.log('🟡 Full Paystack Event Payload:', JSON.stringify(event, null, 2));

  if (event.event === 'charge.success') {
    const amount = parseInt(event.data.amount) / 100;
    const email = event.data.customer?.email;

    console.log(`✅ Received successful payment: ₦${amount} from ${email}`);

    // Match deposit by email + amount + pending
    const { data: deposit, error: findError } = await supabase
      .from('deposits')
      .select('*')
      .eq('email', email)
      .eq('amount', amount)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!deposit) {
      console.warn(`⚠️ No matching pending deposit for ${email}, ₦${amount}`);
      return res.sendStatus(200); // Still acknowledge webhook
    }

    // Mark deposit completed
    const { error: updateError } = await supabase
      .from('deposits')
      .update({ status: 'completed', updated_at: new Date().toISOString() })
      .eq('id', deposit.id);

    if (updateError) {
      console.error('❌ Failed to update deposit status', updateError);
      return res.sendStatus(500);
    }

    // Increment wallet balance
    const { error: balanceError } = await supabase.rpc('increment_balance_v2', {
      amount: amount,
      user_id: deposit.user_id,
    });

    if (balanceError) {
      console.error('❌ Failed to update wallet balance', balanceError);
      return res.sendStatus(500);
    }

    console.log(`💰 Wallet updated for user ${deposit.user_id}`);
  }

  res.sendStatus(200);
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
