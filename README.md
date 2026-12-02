# Cut Sense Salon — Online Booking Page

Static HTML/CSS/JS booking page for **Cut Sense Salon** (Rahim Yar Khan), backed by Supabase (`kjzezohidilevktittoj`) and deployable to Cloudflare Pages with no build step.

## Features
- Black + Gold theme with shop logo (`logo_gold.png`)
- Bilingual English + Urdu UI
- 5 packages + 10 single services
- `?service=` query parameter pre-selection
- Live slot availability (`get_public_slot_availability`) and pending booking creation (`create_public_booking`)
- AI booking uses the server-side `create_booking` tool, checks live availability, and leaves the request pending owner confirmation
- If AI is unavailable, the chat shows a fallback and the booking form remains usable
- AI assistant quota: 25 messages per source IP per day

Run the assistant fallback regression with `node --test test/assistant.test.js`.
