/**
 * Google Apps Script API Helper
 * 
 * Provides standardized functions for making calls to Google Apps Script endpoints
 * with proper error handling, response parsing, and logging.
 */

export interface GASResponse<T = any> {
  status: 'OK' | 'ERROR';
  result?: T;
  message?: string;
}

export interface GASError {
  error: string;
  details?: {
    status?: number;
    response?: string;
    rawResponse?: string;
    parseError?: string;
    gasResponse?: any;
  };
}

/**
 * Makes a call to Google Apps Script with standardized error handling
 * 
 * @param payload - The payload to send to GAS
 * @param context - Context for error messages (e.g., 'create user', 'get projects')
 * @returns Promise with parsed response or error
 */
export async function callGAS<T = any>(
  payload: any, 
  context: string
): Promise<{ success: true; data: T } | { success: false; error: GASError }> {
  
  const gasUrl = process.env.GAS_WEB_URL;
  if (!gasUrl) {
    return {
      success: false,
      error: {
        error: 'GAS_WEB_URL environment variable not configured',
        details: {}
      }
    };
  }

  try {
    // Make the API call with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 300000); // 200 second timeout
    
    const gasResponse = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    
    clearTimeout(timeoutId); // Clear timeout if request completes
    
    // Get response text first for debugging
    const responseText = await gasResponse.text();
    
    // Handle HTTP errors
    if (!gasResponse.ok) {
      console.error(`Google Apps Script HTTP error (${context}):`, gasResponse.status, responseText);
      return {
        success: false,
        error: {
          error: `Failed to ${context}`,
          details: {
            status: gasResponse.status,
            response: responseText
          }
        }
      };
    }
    
    // Try to parse as JSON
    let gasResult: GASResponse<T>;
    try {
      gasResult = JSON.parse(responseText);
    } catch (parseError) {
      console.error(`Failed to parse response as JSON (${context}):`, parseError);
      return {
        success: false,
        error: {
          error: `Invalid response from ${context} service`,
          details: {
            rawResponse: responseText,
            parseError: parseError instanceof Error ? parseError.message : 'Unknown parse error'
          }
        }
      };
    }
    
    // Handle GAS business logic errors
    if (gasResult.status !== 'OK') {
      console.error(`Google Apps Script returned error (${context}):`, gasResult.message);
      return {
        success: false,
        error: {
          error: `${context} error: ${gasResult.message}`,
          details: {
            gasResponse: gasResult
          }
        }
      };
    }

    // Success case
    return {
      success: true,
      data: gasResult.result as T
    };

  } catch (gasError) {
    console.error(`Error calling Google Apps Script (${context}):`, gasError);
    return {
      success: false,
      error: {
        error: `Failed to communicate with ${context} service`,
        details: {
          parseError: gasError instanceof Error ? gasError.message : 'Unknown error'
        }
      }
    };
  }
}

/**
 * Helper function to create standardized error responses for Next.js API routes
 * 
 * @param gasResult - The result from callGAS
 * @param context - Context for the error message
 * @returns NextResponse with appropriate error details
 */
export function handleGASError(gasResult: { success: false; error: GASError }, context: string) {
  const { error, details } = gasResult.error;
  
  return {
    error: error,
    details: details
  };
} 