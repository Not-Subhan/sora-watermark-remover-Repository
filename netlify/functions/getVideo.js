const axios = require('axios');

exports.handler = async function (event, context) {
  // 1. CORS Headers - Critical for frontend communication
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };

  // Handle preflight OPTIONS request
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  try {
    // 2. Input Validation
    const targetUrl = event.queryStringParameters.url;
    if (!targetUrl) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Missing "url" query parameter' }),
      };
    }

    // 3. Lightweight HTTP Request (Spoofing a real browser)
    // We use a realistic User-Agent to avoid immediate 403 blocks.
    const response = await axios.get(targetUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      },
    });

    const html = response.data;
    let videoUrl = null;

    // --- EXTRACTION STRATEGIES ---

    // Strategy A: Open Graph Meta Tags (Most reliable for general sites)
    // Looks for <meta property="og:video" content="...">
    const ogVideoRegex = /<meta\s+property="og:video(?::secure_url)?"\s+content="([^"]+)"/i;
    const ogMatch = html.match(ogVideoRegex);
    if (ogMatch && ogMatch[1]) {
      videoUrl = ogMatch[1];
    }

    // Strategy B: "Next.js" Data Pattern (The requested logic)
    // Many modern AI video sites use Next.js, storing state in <script id="__NEXT_DATA__">
    if (!videoUrl) {
      const nextDataRegex = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/;
      const nextDataMatch = html.match(nextDataRegex);

      if (nextDataMatch && nextDataMatch[1]) {
        try {
          const jsonData = JSON.parse(nextDataMatch[1]);
          // Recursive search for ".mp4" in the JSON object
          videoUrl = findKeyInObject(jsonData, 'mp4'); 
        } catch (e) {
          console.error("JSON Parse error", e);
        }
      }
    }

    // Strategy C: Brute Force Regex (Fallback)
    // Looks for any string inside quotes that starts with http and ends with .mp4
    if (!videoUrl) {
      const mp4Regex = /https?:\/\/[^"']+\.mp4/i;
      const directMatch = html.match(mp4Regex);
      if (directMatch) {
        videoUrl = directMatch[0];
      }
    }

    if (videoUrl) {
      // Decode HTML entities if present (e.g., &amp; -> &)
      videoUrl = videoUrl.replace(/&amp;/g, '&');
      
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ success: true, url: videoUrl }),
      };
    } else {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ success: false, error: 'No raw video source found. Site may be protected by heavy JS execution.' }),
      };
    }

  } catch (error) {
    console.error(error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ success: false, error: 'Failed to fetch the URL. The link might be invalid or blocking bot requests.' }),
    };
  }
};

// Helper: Recursively search a complex JSON object for a value ending in .mp4
function findKeyInObject(obj, extension) {
  if (typeof obj === 'string') {
    if (obj.includes(`.${extension}`)) return obj;
  } else if (typeof obj === 'object' && obj !== null) {
    for (const key in obj) {
      const result = findKeyInObject(obj[key], extension);
      if (result) return result;
    }
  }
  return null;
}