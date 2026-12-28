
const dotenv = require("dotenv");
dotenv.config();
const {connectPublisher} = require('./src/events/eventpublisher')// redipub sub.
const {connectConsumer} = require('./src/utils/kafka/consumer');
const {connnectProducer} = require('./src/utils/kafka/producer');
const {CONSUMER_TOPICS} = require('./src/utils/kafka/topics')
const app = require('./app')

const connectDB = require("./src/config/db");
const {connectRedis} = require('./src/config/redis')
const {createTopics} = require('./src/utils/kafka/createTopics')
const processOutbox = require('./src/workers/outboxWorker')
const {startInventoryExpirationWorker} = require('./src/workers/inventoryExpirationWorker')
const PORT = process.env.PORT || 5000;  
const startServer = async ()=>{
    try {
        await connectDB();
        await connectRedis();
        await connectPublisher();
        startInventoryExpirationWorker();
        await connnectProducer();
        await createTopics();
        await connectConsumer(Object.values(CONSUMER_TOPICS));
        processOutbox().catch((err)=>{
            console.error("Outbox worker stopped.",err);
            process.exit(1);
            }
        )
        app.listen(PORT, () => {
                console.log(`Server is running on port ${PORT}`);
            }   
        )
        // test();
    } catch (error) {
        console.log("Server startup error",error);
        process.exit(1);
    }
}

startServer();
