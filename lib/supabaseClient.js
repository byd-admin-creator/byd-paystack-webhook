// lib/supabaseClient.js
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

// Create Supabase client using service role key
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

module.exports = supabase;
