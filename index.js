import express from "express";
import cors from "cors";
import "dotenv/config";


const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());
app.use(cors());


import { MongoClient, ObjectId } from 'mongodb';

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


app.get("/", (req, res)=>{
    res.send("FixMate server is running!")
})


app.post("/services", async(req, res)=>{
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

app.post("/repair-requests", async (req, res) => {
  try {
    const repair = req.body;

    const repairData = {
      ...repair,
      status: "Requested",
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


app.patch("/repair-requests/:id/status", async (req, res) => {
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



app.get("/repair-requests", async (req, res) => {
  try {
    const { customerEmail, technicianEmail } = req.query;

    let query = {};

    if (customerEmail) {
      query.customerEmail = customerEmail;
    } else if (technicianEmail) {
      query.technicianEmail = technicianEmail;
    } else {
      return res.status(400).send({
        message: "Customer email or Technician email is required",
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


// Get single booking details


app.get("/repair-requests/:id", async (req, res) => {
  try {
    const id = req.params.id;

    console.log("Booking ID:", id);

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid Booking ID",
      });
    }

    const booking = await bookings.findOne({
      _id: new ObjectId(id),
    });

    console.log("Booking:", booking);

    if (!booking) {
      return res.status(404).send({
        success: false,
        message: "Booking not found",
      });
    }

    res.status(200).send({
      success: true,
      data: booking,
    });

  } catch (error) {
    console.log(error);

    res.status(500).send({
      success: false,
      message: "Server error",
    });
  }
});


app.delete("/repair-requests/:id", async (req, res) => {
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

app.post("/saved-services", async (req, res) => {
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

app.get("/saved-services", async (req, res) => {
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


app.delete("/saved-services", async (req, res) => {
  const { customerEmail, serviceId } = req.body;

  const result = await savedServices.deleteOne({
    customerEmail: customerEmail,
    serviceId: new ObjectId(serviceId),
  });

  res.send(result);
});


//admin services 

app.get("/admin/services", async (req, res) => {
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

app.patch("/admin/services/:id", async (req, res) => {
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

app.get("/admin/bookings", async (req, res) => {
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


app.listen(PORT, ()=>{
    console.log(`FixMate server is running on port ${PORT}`);
})

