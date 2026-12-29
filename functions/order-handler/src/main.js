import { Client, TablesDB, ID } from "node-appwrite";

const allowedServices = [
  "Custom pencil portrait",
  "Existing artwork",
  "Photography",
  "Graphic design"
];

const allowedPayments = [
  "M-Pesa",
  "Airtel Money",
  "HaloPesa",
  "Mixx by Yas"
];

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://kidarts-website.vercel.app",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json"
};

const jsonResponse = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders
  });

export default async ({ req, log }) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { success: false, message: "Only POST requests are allowed." },
      405
    );
  }

  try {
    const body = req.bodyJson ?? JSON.parse(req.bodyText || "{}");

    const customerName = String(body.name || "").trim();
    const customerPhone = String(body.phone || "").trim();
    const orderType = String(body.service || "").trim();
    const paymentMethod = String(body.payment || "").trim();

    if (!customerName || !customerPhone || !orderType || !paymentMethod) {
      return jsonResponse(
        { success: false, message: "Please complete all required fields." },
        400
      );
    }

    if (customerName.length > 120 || customerPhone.length > 40) {
      return jsonResponse(
        { success: false, message: "Some fields are too long." },
        400
      );
    }

    if (!allowedServices.includes(orderType)) {
      return jsonResponse(
        { success: false, message: "Please choose a valid service." },
        400
      );
    }

    if (!allowedPayments.includes(paymentMethod)) {
      return jsonResponse(
        { success: false, message: "Please choose a valid payment method." },
        400
      );
    }

    const framing = String(body.frame || "No") === "Yes";
    const lamination = String(body.lamination || "No") === "Yes";

    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers["x-appwrite-key"]);

    const tablesDB = new TablesDB(client);

    await tablesDB.createRow({
      databaseId: process.env.APPWRITE_DATABASE_ID,
      tableId: process.env.APPWRITE_TABLE_ID,
      rowId: ID.unique(),
      data: {
        customerName,
        customerPhone,
        orderType,
        framing,
        lamination,
        amount: 0,
        paymentMethod,
        paymentStatus: "pending",
        orderStatus: "new"
      }
    });

    log("KIDARTS order saved successfully.");

    return jsonResponse({
      success: true,
      message: "Your artwork request has been received."
    });
  } catch (error) {
    log("KIDARTS order error: " + (error?.message || "Unknown error"));
    return jsonResponse(
      {
        success: false,
        message: "We could not save your request. Please try again later."
      },
      500
    );
  }
};
