import express from "express";
import cors from "cors";
import "dotenv/config";


const app = express();
const PORT = process.env.port || 5000;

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

app.post("repair-requests", async(req, res)=>{
  const repair = req.body;
  const result = await bookings.insertOne(repair);
  res.send(result);
})

app.get("repair-requests", async(req, res)=>{
  const 
})




app.listen(PORT, ()=>{
    console.log(`FixMate server is running on port ${PORT}`);
})

