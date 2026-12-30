const { Client, TablesDB, ID, Account, Query, Storage, InputFile, Permission, Role } = require("node-appwrite");
const { randomBytes } = require("node:crypto");

const allowedServices = [
  "Custom pencil portrait",
  "Existing artwork",
  "Photography",
  "Graphic design"
];
const allowedPayments = ["M-Pesa", "Airtel Money", "HaloPesa", "Mixx by Yas"];
const allowedDeliveryMethods = ["bus_station", "headquarters_pickup"];
const allowedArtworkStatuses = ["not_started", "in_progress", "finishing", "completed", "ready_to_ship"];
const allowedDeliveryStatuses = ["not_shipped", "ready_for_collection", "shipped", "delivered"];
const allowedQuoteStatuses = ["pending", "accepted", "negotiating", "declined"];

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://kidarts-website.vercel.app",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Appwrite-User-JWT",
  "Content-Type": "application/json"
};
const jsonResponse = (res, data, status = 200) => res.json(data, status, corsHeaders);

function databaseClient(req) {
  return new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(req.headers["x-appwrite-key"]);
}
async function requireAdmin(req, log) {
  const headers = req.headers || {};
  const jwtHeader = Object.keys(headers).find(key => key.toLowerCase() === "x-appwrite-user-jwt");
  const jwt = jwtHeader ? headers[jwtHeader] : null;
  log("Admin auth check: JWT present=" + Boolean(jwt));
  if (!jwt || !process.env.ADMIN_USER_ID) return false;
  const userClient = new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setJWT(jwt);
  const user = await new Account(userClient).get();
  return user.$id === process.env.ADMIN_USER_ID;
}
function readBody(req) {
  return req.bodyJson ?? JSON.parse(req.bodyText || "{}");
}
function safeText(value, max = 500) {
  return String(value ?? "").trim().slice(0, max);
}
function validMoney(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 && number <= 100000000 ? number : null;
}
function publicOrder(row) {
  return {
    customerName: row.customerName,
    orderType: row.orderType,
    requestDescription: row.requestDescription,
    amount: row.amount,
    artworkPrice: row.artworkPrice,
    deliveryPrice: row.deliveryPrice,
    paymentStatus: row.paymentStatus,
    paymentMethod: row.paymentMethod,
    quoteStatus: row.quoteStatus,
    artworkStatus: row.artworkStatus,
    progressPercent: row.progressPercent,
    progressMessage: row.progressMessage,
    progressUpdatedAt: row.progressUpdatedAt,
    progressPhotoUrl: row.progressPhotoUrl,
    finishedArtworkPhotoUrl: row.finishedArtworkPhotoUrl,
    deliveryMethod: row.deliveryMethod,
    deliveryRegion: row.deliveryRegion,
    deliveryDistrict: row.deliveryDistrict,
    deliveryTown: row.deliveryTown,
    busStation: row.busStation,
    deliveryStatus: row.deliveryStatus,
    busCompany: row.busCompany,
    parcelReference: row.parcelReference,
    packagedArtworkPhotoUrl: row.packagedArtworkPhotoUrl,
    deliveryUpdatedAt: row.deliveryUpdatedAt,
    paymentRequestedAt: row.paymentRequestedAt
  };
}

module.exports = async ({ req, res, log }) => {
  if (req.method === "OPTIONS") return res.text("", 200, corsHeaders);
  try {
    const tablesDB = new TablesDB(databaseClient(req));
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const ordersTableId = process.env.APPWRITE_TABLE_ID;
    const donationsTableId = process.env.APPWRITE_DONATIONS_TABLE_ID || "creatorDonations";

    if (req.method === "POST") {
      const body = readBody(req);

      if (body.type === "portfolioStatus") {
        if (!(await requireAdmin(req, log))) return jsonResponse(res, { success: false, message: "Admin access required." }, 401);
        const fileId = safeText(body.fileId, 128);
        const category = safeText(body.category, 30);
        const title = safeText(body.title, 40);
        const description = safeText(body.description, 70);
        if (!fileId || !["pencil", "photography", "design", "videos"].includes(category) || typeof body.published !== "boolean") {
          return jsonResponse(res, { success: false, message: "Invalid portfolio publication details." }, 400);
        }
        const storage = new Storage(databaseClient(req));
        const metadata = { kind: "kidarts-portfolio", fileId, category, title, description, published: body.published, createdAt: new Date().toISOString() };
        await storage.createFile({
          bucketId: "artworkimages",
          fileId: ID.unique(),
          file: InputFile.fromBuffer(Buffer.from(JSON.stringify(metadata)), "kidarts-portfolio-" + fileId + "-" + ID.unique() + ".json"),
          permissions: [Permission.read(Role.any())]
        });
        return jsonResponse(res, { success: true, message: body.published ? "Portfolio item published." : "Portfolio item unpublished." });
      }

      if (body.type === "portfolioUpload") {
        if (!(await requireAdmin(req, log))) {
          return jsonResponse(res, { success: false, message: "Admin access required." }, 401);
        }
        const category = safeText(body.category, 30);
        const title = safeText(body.title, 40);
        const description = safeText(body.description, 70);
        const fileName = safeText(body.fileName, 180) || "portfolio-upload";
        const fileBase64 = String(body.fileBase64 || "");
        if (!["pencil", "photography", "design", "videos"].includes(category) || !title || !fileBase64) {
          return jsonResponse(res, { success: false, message: "Missing portfolio details or file." }, 400);
        }
        const isVideo = category === "videos";
        const isAllowedType = isVideo
          ? /^video\/(mp4|webm|quicktime)$/i.test(safeText(body.fileType, 100))
          : /^image\/(jpeg|png|webp|gif)$/i.test(safeText(body.fileType, 100));
        if (!isAllowedType) return jsonResponse(res, { success: false, message: "Choose a supported image or video for this collection." }, 400);
        const bytes = Buffer.from(fileBase64, "base64");
        if (!bytes.length || bytes.length > 12 * 1024 * 1024) {
          return jsonResponse(res, { success: false, message: "File is empty or exceeds the 12 MB upload limit." }, 413);
        }
        const storage = new Storage(databaseClient(req));
        const bucketId = "artworkimages";
        const file = await storage.createFile({
          bucketId,
          fileId: ID.unique(),
          file: InputFile.fromBuffer(bytes, fileName),
          permissions: [Permission.read(Role.any())]
        });
        const metadata = {
          kind: "kidarts-portfolio",
          fileId: file.$id,
          category,
          title,
          description,
          createdAt: new Date().toISOString()
        };
        await storage.createFile({
          bucketId,
          fileId: ID.unique(),
          file: InputFile.fromBuffer(Buffer.from(JSON.stringify(metadata)), "kidarts-portfolio-" + file.$id + ".json"),
          permissions: [Permission.read(Role.any())]
        });
        log("KIDARTS portfolio item uploaded through the server function.");
        return jsonResponse(res, { success: true, fileId: file.$id, message: "Portfolio item published." });
      }

      if (body.type === "donation") {
        const donorName = safeText(body.donorName, 150);
        const donorPhone = safeText(body.donorPhone, 30);
        const amount = validMoney(body.amount);
        const paymentMethod = safeText(body.paymentMethod, 50);
        const donorMessage = safeText(body.donorMessage, 500);
        if (!amount || amount < 1 || !paymentMethod || !allowedPayments.includes(paymentMethod)) {
          return jsonResponse(res, { success: false, message: "Enter a valid donation amount and payment method." }, 400);
        }
        const donation = await tablesDB.createRow({
          databaseId, tableId: donationsTableId, rowId: ID.unique(),
          data: { donorName, donorPhone, amount, paymentMethod, paymentStatus: "pending", donorMessage }
        });
        log("KIDARTS donation request saved.");
        return jsonResponse(res, { success: true, donationId: donation.$id, message: "Thank you. Your support request has been received." });
      }

      const customerName = safeText(body.name, 120);
      const customerPhone = safeText(body.phone, 40);
      const orderType = safeText(body.service, 120);
      const paymentMethod = safeText(body.payment, 50);
      if (!customerName || !customerPhone || !orderType || !paymentMethod) {
        return jsonResponse(res, { success: false, message: "Please complete all required fields." }, 400);
      }
      if (!allowedServices.includes(orderType) || !allowedPayments.includes(paymentMethod)) {
        return jsonResponse(res, { success: false, message: "Please choose a valid service and payment method." }, 400);
      }
      const deliveryMethod = safeText(body.deliveryMethod, 50) || "bus_station";
      if (!allowedDeliveryMethods.includes(deliveryMethod)) {
        return jsonResponse(res, { success: false, message: "Please choose a valid delivery method." }, 400);
      }
      const trackingToken = randomBytes(32).toString("hex");
      const order = await tablesDB.createRow({
        databaseId, tableId: ordersTableId, rowId: ID.unique(),
        data: {
          customerName, customerPhone, orderType,
          requestDescription: safeText(body.details, 5000),
          framing: String(body.frame || "No") === "Yes",
          lamination: String(body.lamination || "No") === "Yes",
          amount: 0, artworkPrice: 0, deliveryPrice: 0,
          paymentMethod, paymentStatus: "pending", orderStatus: "new",
          deliveryMethod,
          deliveryRegion: safeText(body.deliveryRegion, 100),
          deliveryDistrict: safeText(body.deliveryDistrict, 100),
          deliveryTown: safeText(body.deliveryTown, 100),
          busStation: safeText(body.busStation, 150),
          deliveryInstructions: safeText(body.deliveryInstructions, 500),
          deliveryStatus: "not_shipped",
          quoteStatus: "pending",
          artworkStatus: "not_started",
          progressPercent: 0,
          progressMessage: "Your request has been received.",
          trackingToken
        }
      });
      log("KIDARTS order saved successfully.");
      return jsonResponse(res, {
        success: true,
        message: "Your artwork request has been received.",
        trackingUrl: "https://kidarts-website.vercel.app/track.html?token=" + trackingToken,
        trackingToken,
        orderId: order.$id
      });
    }

    if (req.method === "GET") {
      const token = safeText(req.query?.token, 128);
      if (token) {
        const found = await tablesDB.listRows({
          databaseId, tableId: ordersTableId,
          queries: [Query.equal("trackingToken", token), Query.limit(1)]
        });
        if (!found.rows?.length) return jsonResponse(res, { success: false, message: "Tracking link not found." }, 404);
        return jsonResponse(res, { success: true, order: publicOrder(found.rows[0]) });
      }
      if (!(await requireAdmin(req, log))) {
        return jsonResponse(res, { success: false, message: "Admin access required." }, 401);
      }
      const [orders, donations] = await Promise.all([
        tablesDB.listRows({ databaseId, tableId: ordersTableId, queries: [] }),
        tablesDB.listRows({ databaseId, tableId: donationsTableId, queries: [] })
      ]);
      return jsonResponse(res, { success: true, rows: orders.rows || [], donations: donations.rows || [] });
    }

    if (req.method === "PATCH") {
      if (!(await requireAdmin(req, log))) {
        return jsonResponse(res, { success: false, message: "Admin access required." }, 401);
      }
      const body = readBody(req);
      const rowId = safeText(body.rowId, 128);
      if (!rowId) return jsonResponse(res, { success: false, message: "Missing record ID." }, 400);

      if (body.recordType === "donation") {
        const paymentStatus = safeText(body.paymentStatus, 50);
        if (!["pending", "received", "rejected"].includes(paymentStatus)) {
          return jsonResponse(res, { success: false, message: "Invalid donation payment status." }, 400);
        }
        const data = { paymentStatus };
        if (paymentStatus === "received") data.paymentVerifiedAt = new Date().toISOString();
        if (body.paymentReference !== undefined) data.paymentReference = safeText(body.paymentReference, 150);
        const updated = await tablesDB.updateRow({ databaseId, tableId: donationsTableId, rowId, data });
        return jsonResponse(res, { success: true, row: updated, message: "Donation updated." });
      }

      const existing = await tablesDB.getRow({ databaseId, tableId: ordersTableId, rowId });
      log("Admin order update received: artworkPrice supplied=" + (body.artworkPrice !== undefined) + ", deliveryPrice supplied=" + (body.deliveryPrice !== undefined) + ", paymentStatus supplied=" + (body.paymentStatus !== undefined));
      const data = {};
      // Allow an administrator to repair legacy artwork orders created before tracking tokens were enabled.
      // Never replace an existing customer tracking token.
      if (body.generateTrackingToken === true && !existing.trackingToken) {
        data.trackingToken = randomBytes(32).toString("hex");
      }
      if (body.amount !== undefined && body.artworkPrice === undefined && body.deliveryPrice === undefined) {
        const legacyAmount = validMoney(body.amount);
        if (legacyAmount === null) return jsonResponse(res, { success: false, message: "Enter a valid price in TZS." }, 400);
        data.amount = legacyAmount;
      }
      if (body.artworkPrice !== undefined) {
        const price = validMoney(body.artworkPrice);
        if (price === null) return jsonResponse(res, { success: false, message: "Enter a valid artwork price." }, 400);
        data.artworkPrice = price;
      }
      if (body.deliveryPrice !== undefined) {
        const price = validMoney(body.deliveryPrice);
        if (price === null) return jsonResponse(res, { success: false, message: "Enter a valid delivery price." }, 400);
        data.deliveryPrice = body.deliveryMethod === "headquarters_pickup" ? 0 : price;
      }
      if (body.deliveryMethod !== undefined) {
        if (!allowedDeliveryMethods.includes(body.deliveryMethod)) return jsonResponse(res, { success: false, message: "Invalid delivery method." }, 400);
        data.deliveryMethod = body.deliveryMethod;
        if (body.deliveryMethod === "headquarters_pickup") data.deliveryPrice = 0;
      }
      // Always recalculate the recorded order total from the saved price components.
      // Payment status is independent of the amount and must never reset the total.
      const artworkTotal = data.artworkPrice ?? Number(existing.artworkPrice ?? existing.amount ?? 0);
      const deliveryTotal = data.deliveryPrice ?? Number(existing.deliveryPrice ?? 0);
      data.amount = artworkTotal + deliveryTotal;
      if (body.quoteStatus !== undefined) {
        if (!allowedQuoteStatuses.includes(body.quoteStatus)) return jsonResponse(res, { success: false, message: "Invalid quotation status." }, 400);
        data.quoteStatus = body.quoteStatus;
      }
      if (body.progressPercent !== undefined) {
        const percent = Number(body.progressPercent);
        if (!Number.isInteger(percent) || percent < 0 || percent > 100) return jsonResponse(res, { success: false, message: "Progress must be between 0 and 100." }, 400);
        data.progressPercent = percent;
        data.progressUpdatedAt = new Date().toISOString();
        if (percent === 100) {
          data.artworkStatus = "completed";
          data.paymentRequestedAt = new Date().toISOString();
        } else if (percent > 0) {
          data.artworkStatus = "in_progress";
        }
      }
      if (body.artworkStatus !== undefined) {
        if (!allowedArtworkStatuses.includes(body.artworkStatus)) return jsonResponse(res, { success: false, message: "Invalid artwork status." }, 400);
        data.artworkStatus = body.artworkStatus;
      }
      if (body.progressMessage !== undefined) data.progressMessage = safeText(body.progressMessage, 500);
      for (const field of ["progressPhotoUrl", "finishedArtworkPhotoUrl", "packagedArtworkPhotoUrl"]) {
        if (body[field] !== undefined) data[field] = safeText(body[field], 2000);
      }
      if (body.paymentReference !== undefined) data.paymentReference = safeText(body.paymentReference, 150);
      if (body.paymentStatus !== undefined) {
        if (!["pending", "paid"].includes(body.paymentStatus)) return jsonResponse(res, { success: false, message: "Invalid payment status." }, 400);
        if (body.paymentStatus === "paid") data.paymentVerifiedAt = new Date().toISOString();
        data.paymentStatus = body.paymentStatus;
      }
      if (body.orderStatus !== undefined) {
        if (!["new", "in progress", "completed", "cancelled"].includes(body.orderStatus)) return jsonResponse(res, { success: false, message: "Invalid order status." }, 400);
        data.orderStatus = body.orderStatus;
      }
      if (body.deliveryStatus !== undefined) {
        if (!allowedDeliveryStatuses.includes(body.deliveryStatus)) return jsonResponse(res, { success: false, message: "Invalid delivery status." }, 400);
        const effectivePaymentStatus = body.paymentStatus ?? existing.paymentStatus;
        if (["ready_for_collection", "shipped", "delivered"].includes(body.deliveryStatus) && effectivePaymentStatus !== "paid") {
          return jsonResponse(res, { success: false, message: "Confirm payment before updating delivery." }, 400);
        }
        data.deliveryStatus = body.deliveryStatus;
        data.deliveryUpdatedAt = new Date().toISOString();
      }
      if (body.busCompany !== undefined) data.busCompany = safeText(body.busCompany, 150);
      if (body.parcelReference !== undefined) data.parcelReference = safeText(body.parcelReference, 150);
      if (!Object.keys(data).length) return jsonResponse(res, { success: false, message: "No changes supplied." }, 400);

      log("Saving order totals: artworkPrice=" + String(data.artworkPrice ?? existing.artworkPrice ?? "unchanged") + ", deliveryPrice=" + String(data.deliveryPrice ?? existing.deliveryPrice ?? "unchanged") + ", amount=" + String(data.amount));
      const updated = await tablesDB.updateRow({ databaseId, tableId: ordersTableId, rowId, data });
      log("Order row saved: amount=" + String(updated.amount) + ", artworkPrice=" + String(updated.artworkPrice));
      return jsonResponse(res, { success: true, row: updated, message: "Order updated." });
    }

    return jsonResponse(res, { success: false, message: "Method not allowed." }, 405);
  } catch (error) {
    log("KIDARTS order error: " + (error?.message || "Unknown error"));
    log("KIDARTS error details: " + (error?.stack || "No stack available"));
    return jsonResponse(res, { success: false, message: "We could not complete that request. Please try again." }, 500);
  }
};
