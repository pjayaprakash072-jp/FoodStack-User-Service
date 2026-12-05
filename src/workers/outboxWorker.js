const Outbox = require('../models/Outbox');

const {
  publishMessage
} = require('../utils/kafka/producer');

const processOutbox = async()=>{
  

  while(true){
    const now = new Date();

    let event;
    try {

      event = await Outbox.findOneAndUpdate(
        {
          $or:[
            {
              status:"PENDING",
              nextAttempt:{
                $lte: now
              }
            },
            {
              status:"PROCESSING",
              lockedUntil:{
                $lte:now
              }
            }
          ]
        },
        {
          $set:{
            status:"PROCESSING",
            lockedUntil:new Date(Date.now()+60000)
          },
          $inc:{
            attempts: 1
          }
        },
        {
          returnDocument: true,
          sort:{
            createdAt:1
          }
        }
      )
      if(!event){
        await new Promise(resolve => setTimeout(resolve, 2000));
        continue;
      }

      await publishMessage(event.topic, event.payload);

      await Outbox.updateOne(
        {
          _id:event._id,
          status:"PROCESSING"
        },
        {
          $set:{
            status:"PUBLISHED",
            publishedAt: new Date(),
            lockedUntil:null,
            latestError:null
          }
        }
      )
      console.log("Outbox event published :", event.eventId);


    } catch (error) {
      console.error("Outbox worker error:",error);

      if(event){
        const delay = Math.min(
          1000*(2**(event.attempts)),
          60000
        )

        await Outbox.updateOne(
          {
            _id:event._id,
            status:"PROCESSING"
          },
          {
            $set:{
              status:"PENDING",
              nextAttempt: new Date( Date.now()+ delay),
              lockedUntil:null,
              latestError: error.message
            }
          }
        )
      }

      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }
}

module.exports = processOutbox;