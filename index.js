import express from "express";
import cors from "cors";
import "dotenv/config";
import Stripe from "stripe";

const app = express();
const PORT = process.env.PORT || 5000;

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);







import { MongoClient, ObjectId } from 'mongodb';
import { createRemoteJWKSet, jwtVerify } from "jose";

const client = new MongoClient(`mongodb://${process.env.DB_USER}:${process.env.DB_PASSWORD}@ac-fp5z2sz-shard-00-00.yfbjwpb.mongodb.net:27017,ac-fp5z2sz-shard-00-01.yfbjwpb.mongodb.net:27017,ac-fp5z2sz-shard-00-02.yfbjwpb.mongodb.net:27017/?ssl=true&replicaSet=atlas-fg8pkp-shard-0&authSource=admin`);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}


const connectedClient = await connectToMongoDB();
const fixMateCollection = connectedClient.db("FixMate");
const services = fixMateCollection.collection("services");
const bookings = fixMateCollection.collection("bookings")
const savedServices = fixMateCollection.collection("savedServices");
const payments = fixMateCollection.collection("payments");
const users = fixMateCollection.collection("user")




app.post(
  "/api/webhooks/stripe",
  express.raw({ type: "application/json" }),
  async (req, res) => {

    const signature = req.headers["stripe-signature"];

    let event;

    // Verify Stripe signature
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        signature,
        process.env.STRIPE_WEBHOOK_SECRET
      );

    } catch (error) {
      console.log("Stripe verification failed:", error.message);

      return res.status(400).send(
        `Webhook Error: ${error.message}`
      );
    }

    console.log("Stripe Event:", event.type);

    try {

      if (event.type === "checkout.session.completed") {

        const session = event.data.object;

        console.log("Payment Status:", session.payment_status);
        console.log("Metadata:", session.metadata);

       
if (session.payment_status === "paid") {

  const bookingId = session.metadata?.bookingId;

  if (!bookingId || !ObjectId.isValid(bookingId)) {
    return res.status(400).send("Invalid booking ID");
  }

  // 1. Find booking
  const booking = await bookings.findOne({
    _id: new ObjectId(bookingId),
  });

  if (!booking) {
    return res.status(404).send("Booking not found");
  }

  // 2. Find related service
  const service = await services.findOne({
    _id: new ObjectId(booking.serviceId),
  });

  if (!service) {
    return res.status(404).send("Service not found");
  }

  // 3. Create payment document
  const paymentData = {
    bookingId: booking._id.toString(),

    serviceTitle: booking.serviceTitle,

    customerName: booking.customerName,
    customerEmail: booking.customerEmail,

    technicianName: service.technicianName,
    technicianEmail: booking.technicianEmail,

    amount: Number(booking.finalAmount),

    currency: session.currency || "usd",

    transactionId:
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || "",

    stripeSessionId: session.id,

    paymentStatus: "paid",

    paidAt: new Date(),
  };

  // 4. Insert payment only once
  const paymentResult = await payments.updateOne(
    {
      stripeSessionId: session.id,
    },
    {
      $setOnInsert: paymentData,
    },
    {
      upsert: true,
    }
  );

  console.log("Payment record:", paymentResult);

  // 5. Update booking payment status
  const bookingResult = await bookings.updateOne(
    {
      _id: booking._id,
    },
    {
      $set: {
        paymentStatus: "paid",
        stripeSessionId: session.id,
      },
    }
  );

  console.log("Booking updated:", bookingResult.modifiedCount);

  console.log("Payment saved successfully!");
}

      }

      return res.status(200).json({
        received: true,
      });

    } catch (error) {

      console.error("Webhook processing error:", error);

      return res.status(500).send(
        "Webhook processing failed"
      );
    }
  }
);

// JSON middleware MUST be after webhook
app.use(express.json());
app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
);


const checkAuthenticetedUser= async(req, res, next)=>{
  const token = req.headers.authorization?.split(" ")[1];
  console.log("Received token:", token);
  if (!token) {
    return res.status(401).send({
      message: "Unauthorized: No token provided",
    });
  }
  try {
    const JWKS = createRemoteJWKSet(
      new URL(`${process.env.CLIENT_URL}/api/auth/jwks`)
    )
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: process.env.CLIENT_URL, // Should match your JWT issuer, which is the BASE_URL
      audience: process.env.CLIENT_URL, // Should match your JWT audience, which is the BASE_URL by default
    })
    console.log("Authenticated user:", payload)

    req.user= {
      name: payload.name,
      email: payload.email,
      accountType: payload.accountType,
      role: payload.role,
    }


  } catch (error) {
    console.error("Authentication error:", error);
    return res.status(401).send({
      message: "Unauthorized: Invalid token",
    });
  }
  next()
}


const verifyRole = (roles)=>{
  return (req, res, next)=>{
   const accountType = String(
      req.user?.accountType || ""
    ).toLowerCase();
    
    if(roles.includes(accountType)){
      return next();
    }else{
      return res.status(403).send({
        message: "Forbidden: Insufficient role",
      });
    }
  }
}


app.get("/", (req, res)=>{
    res.send("FixMate server is running!")
})




app.post("/services", checkAuthenticetedUser, verifyRole([ "technician" ]), async(req, res)=>{
  const service = req.body;
  const reslut = await services.insertOne(service);
  res.send(reslut)

})



app.get("/services", async (req, res) => {
  try {
    const {
      technicianEmail,
      search,
      category,
      mode,
      sort,
    } = req.query;

    // Technician's own services
    // Otherwise, show public approved services
    const query = technicianEmail
      ? { technicianEmail: String(technicianEmail) }
      : {
          approvalStatus: "approved",
          isAvailable: true,
        };

    // Search by title or category
    if (search) {
      const safeSearch = String(search).replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );

      query.$or = [
        { title: { $regex: safeSearch, $options: "i" } },
        { category: { $regex: safeSearch, $options: "i" } },
      ];
    }

    // Category filter
    if (category) {
      query.category = String(category);
    }

    // Service mode filter
    if (mode) {
      query.serviceMode = String(mode);
    }

    // Sorting
    let sortOption = { createdAt: -1 };

    if (sort === "price-low") {
      sortOption = { basePrice: 1 };
    } else if (sort === "price-high") {
      sortOption = { basePrice: -1 };
    }

    const result = await services
      .find(query)
      .sort(sortOption)
      .toArray();

    // Technician page expects an array.
    // Public page expects { success, data }.
    if (technicianEmail) {
      return res.send(result);
    }

    res.send({
      success: true,
      data: result,
    });

  } catch (error) {
    console.error(error);

    res.status(500).send({
      message: "Failed to fetch services",
    });
  }
});

// PATCH: Update a service
app.patch("/services/:id", checkAuthenticetedUser, verifyRole([ "technician" ]), async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid service ID",
      });
    }

    const updatedData = { ...req.body };

    // Prevent updating MongoDB's _id
    delete updatedData._id;

    const result = await services.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: updatedData,
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: "Service not found",
      });
    }

    res.send({
      message: "Service updated successfully",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    res.status(500).send({
      message: "Failed to update service",
      error: error.message,
    });
  }
});

// DELETE: Delete a service
app.delete("/services/:id", checkAuthenticetedUser, verifyRole([ "technician" ]), async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid service ID",
      });
    }

    const result = await services.deleteOne({
      _id: new ObjectId(id),
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        message: "Service not found",
      });
    }

    res.send({
      message: "Service deleted successfully",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    res.status(500).send({
      message: "Failed to delete service",
      error: error.message,
    });
  }
});


// Get Latest 6 Featured Services
app.get("/featured-services", async (req, res) => {
  try {
    const featuredServices = await services
      .find({
        approvalStatus: "approved",
        isAvailable: true,
      })
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray();

    res.send(featuredServices);
  } catch (error) {
    res.status(500).send({
      message: "Failed to fetch featured services",
    });
  }
});

app.get("/services/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const service = await services.findOne({
      _id: new ObjectId(id),
    });

    if (!service) {
      return res.status(404).send({
        message: "Service not found",
      });
    }

    res.send(service);

  } catch (error) {
    res.status(500).send({
      message: "Failed to get service",
    });
  }
});

app.post("/repair-requests", checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  try {
    const repair = req.body;

    const repairData = {
      ...repair,
      status: "Requested",
      paymentStatus:"unpaid",
      createdAt: new Date(),
    };

    const result = await bookings.insertOne(repairData);

    res.status(201).send({
      success: true,
      message: "Repair request submitted successfully",
      insertedId: result.insertedId,
    });
  } catch (error) {
    res.status(500).send({
      success: false,
      message: "Failed to submit repair request",
    });
  }
});


app.patch("/repair-requests/:id/status", checkAuthenticetedUser, verifyRole([ "technician" ]), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatus = [
      "Requested",
      "Accepted",
      "In Progress",
      "Completed",
      "Rejected",
    ];

    if (!allowedStatus.includes(status)) {
      return res.status(400).send({
        success: false,
        message: "Invalid status",
      });
    }

    const result = await bookings.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status: status,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        success: false,
        message: "Repair request not found",
      });
    }

    res.send({
      success: true,
      message: "Status updated successfully",
    });

  } catch (error) {
    console.error(error);

    res.status(500).send({
      success: false,
      message: "Failed to update status",
    });
  }
});



app.get("/repair-requests", checkAuthenticetedUser, verifyRole([ "technician" ]), async (req, res) => {
  console.log("Authenticated user:", req.user);
  try {
    const {  technicianEmail } = req.query;

    let query = {};

    if (technicianEmail) {
      query.technicianEmail = technicianEmail;
    } else {
      return res.status(400).send({
        message: "Technician email is required",
      });
    }

    const result = await bookings
      .find(query)
      .sort({ _id: -1 })
      .toArray();

    res.send(result);
  } catch (error) {
    res.status(500).send({
      message: "Failed to get repair requests",
    });
  }
});

app.get("/bookings", checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
 const { customerEmail, technicianEmail } = req.query;
 try{
   const query = {};
    if (customerEmail) {
      query.customerEmail = customerEmail;
    }else {
      return res.status(400).send({
        message: "Customer email is required",
      });
    }

    const result = await bookings
      .find(query)
      .sort({ _id: -1 })
      .toArray();

    res.send(result);
  } catch (error) {
    res.status(500).send({
      message: "Failed to get repair requests",
    });
  }
})

// Get single booking details

app.get("/repair-requests/:id",checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  try {
    const { id } = req.params;
    const { email } = req.query;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid booking ID",
      });
    }

    const booking = await bookings.findOne({
      _id: new ObjectId(id),
      customerEmail: email,
    });

    if (!booking) {
      return res.status(404).send({
        message: "Booking not found",
      });
    }

    res.send(booking);

  } catch (error) {
    res.status(500).send({
      message: "Failed to get booking",
    });
  }
});


// Get single booking details



app.delete("/repair-requests/:id", checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  try {
    const { id } = req.params;
    const email = req.query.email;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid booking ID",
      });
    }

    if (!email) {
      return res.status(400).send({
        message: "Customer email is required",
      });
    }

    const result = await bookings.deleteOne({
      _id: new ObjectId(id),
      customerEmail: email,
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        message: "Booking not found",
      });
    }

    res.send({
      success: true,
      message: "Booking deleted successfully",
    });

  } catch (error) {
    console.log(error);

    res.status(500).send({
      message: "Failed to delete booking",
    });
  }
});




//saves services

app.post("/saved-services", checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  const { customerEmail, serviceId } = req.body;

  if (!customerEmail || !serviceId) {
    return res.send({ message: "Missing information" });
  }

  const service = await services.findOne({
    _id: new ObjectId(serviceId),
    approvalStatus: "approved",
    isAvailable: true,
  });

  if (!service) {
    return res.send({ message: "Service not found" });
  }

  const alreadySaved = await savedServices.findOne({
    customerEmail: customerEmail,
    serviceId: new ObjectId(serviceId),
  });

  if (alreadySaved) {
    return res.send({ message: "Already saved" });
  }

  const result = await savedServices.insertOne({
    customerEmail: customerEmail,
    serviceId: new ObjectId(serviceId),
    createdAt: new Date(),
  });

  res.send(result);
});

app.get("/saved-services", checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  const customerEmail = req.query.customerEmail;

  const savedList = await savedServices
    .find({ customerEmail: customerEmail })
    .toArray();

  const result = [];

  for (const item of savedList) {
    const service = await services.findOne({
      _id: item.serviceId,
    });

    if (service) {
      result.push(service);
    }
  }

  res.send(result);
});


app.delete("/saved-services", checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  const { customerEmail, serviceId } = req.body;

  const result = await savedServices.deleteOne({
    customerEmail: customerEmail,
    serviceId: new ObjectId(serviceId),
  });

  res.send(result);
});



//admin services 

app.get("/admin/services", checkAuthenticetedUser, verifyRole([ "admin" ]), async (req, res) => {
  try {
    const { status } = req.query;

    const query = {};

    if (status && status !== "all") {
      query.approvalStatus = status;
    }

    const result = await services
      .find(query)
      .sort({ approvalStatus: 1, createdAt: -1 })
      .toArray();

    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Failed to get services" });
  }
});

app.patch("/admin/services/:id", checkAuthenticetedUser, verifyRole([ "admin" ]), async (req, res) => {
  try {
    const { id } = req.params;
    const { approvalStatus } = req.body;

    if (!["approved", "rejected"].includes(approvalStatus)) {
      return res.status(400).send({ message: "Invalid status" });
    }

    const result = await services.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          approvalStatus: approvalStatus,
        },
      }
    );

    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Failed to update service" });
  }
});




//admin bookings — read-only list of every booking on the platform

app.get("/admin/bookings", checkAuthenticetedUser, verifyRole([ "admin" ]), async (req, res) => {
  try {
    const { status } = req.query;

    const query = {};

    if (status && status !== "all") {
      query.status = status;
    }

    const list = await bookings
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    /* Amount and technician name come from the related service */
    const result = await Promise.all(
      list.map(async (booking) => {
        let service = null;

        try {
          if (booking.serviceId) {
            service = await services.findOne({
              _id: new ObjectId(String(booking.serviceId)),
            });
          }
        } catch (error) {
          service = null;
        }

        return {
          ...booking,
          amount: service ? service.basePrice : null,
          technicianName: service ? service.technicianName : null,
          paymentStatus: booking.paymentStatus || "unpaid",
        };
      })
    );

    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Failed to get bookings" });
  }
});




app.get("/payments", checkAuthenticetedUser, async (req, res) => {
  try {
    const authResponse = await fetch(
      `${process.env.BETTER_AUTH_URL}/api/auth/get-session`,
      {
        headers: {
          cookie: req.headers.cookie || "",
        },
      }
    );

    if (!authResponse.ok) {
      return res.status(401).send({
        message: "Please login first",
      });
    }

    const authData = await authResponse.json();

    if (!authData?.user) {
      return res.status(401).send({
        message: "Please login first",
      });
    }

    const user = authData.user;

    // Normalize account type and role
    const accountType = String(user.accountType || "").toLowerCase();
    const userRole = String(user.role || "").toLowerCase();

    let query = {};

    // Admin: show all payments
    if (accountType === "admin" || userRole === "admin") {
      query = {};
    }

    // Customer: show only own payments
    else if (accountType === "customer") {
      query = {
        customerEmail: user.email,
      };
    }

    // Technician: only the payments for jobs they did
    else if (accountType === "technician" || userRole === "technician") {
      query = {
        technicianEmail: user.email,
      };
    }

    // Anyone else
    else {
      return res.status(403).send({
        message: "Access denied",
      });
    }

    const paymentList = await payments
      .find(query)
      .sort({ paidAt: -1 })
      .toArray();

    console.log("Logged in user:", user.email);
    console.log("Account type:", accountType);
    console.log("User role:", userRole);
    console.log("Payment count:", paymentList.length);

    res.send(paymentList);

  } catch (error) {
    console.error("Payment History Error:", error);

    res.status(500).send({
      message: "Failed to get payment history",
    });
  }
});










// Payments Related APIs


app.post("/create-checkout-session",checkAuthenticetedUser, verifyRole([ "customer" ]), async (req, res) => {
  try {
    const { bookingId } = req.body;

    const booking = await bookings.findOne({
      _id: new ObjectId(bookingId),
    });

    if (!booking) {
      return res.status(404).send({
        success: false,
        message: "Booking not found",
      });
    }

    if (booking.status !== "Completed") {
      return res.status(400).send({
        success: false,
        message: "Booking is not completed",
      });
    }

    if (booking.paymentStatus === "paid") {
      return res.status(400).send({
        success: false,
        message: "Already paid",
      });
    }

    const service = await services.findOne({
      _id: new ObjectId(booking.serviceId),
    });

    if (!service) {
      return res.status(404).send({
        success: false,
        message: "Service not found",
      });
    }

    const session = await stripe.checkout.sessions.create({
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: booking.serviceTitle,
            },
            unit_amount: Math.round(
              booking.finalAmount * 100
            ),
          },
          quantity: 1,
        },
      ],

      mode: "payment",

      success_url: `${process.env.CLIENT_URL}/success?session_id={CHECKOUT_SESSION_ID}`,

      cancel_url: `${process.env.CLIENT_URL}/cancel`,

      metadata: {
        bookingId: booking._id.toString(),
      },
    });

    res.send({
      success: true,
      url: session.url,
    });

  } catch (error) {
    console.log(error);

    res.status(500).send({
      success: false,
      message: "Checkout failed",
    });
  }
});









app.listen(PORT, ()=>{
    console.log(`FixMate server is running on port ${PORT}`);
})
