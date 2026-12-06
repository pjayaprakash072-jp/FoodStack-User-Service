const User = require('../../../models/User');
const Outbox = require('../../../models/Outbox');
const Inbox = require('../../../models/Inbox');
const crypto = require('crypto');
const mongoose = require('mongoose')
const {KAFKA_TOPICS} = require('../topics');


const requestCreateUser = async(event)=>{

  const session = await mongoose.startSession(); // used to Create db Transaction.

    try{
      const {
        eventId:incomingEventId,
        eventType,
        authId,
        data
      } = event;

      const {
        name,
        email,
        phone
      }  = data;

      if(!incomingEventId || !authId || !name || !email){
        throw new Error("Invalid User registration event!");
      }
      let savedUser;
      let duplicateEvent = false;
      const eventId = crypto.randomUUID();

      await session.withTransaction(
        async()=>{
          //1.  check whether this incoming event was already processed.
          const existingEvent = await Inbox.findOne(
            {
              eventId:incomingEventId
            }
          ).session(session);
          if(existingEvent){
            duplicateEvent = true;
            return;
          }

          // 2. create or retrieve User.
          const user = await User.findOneAndUpdate(
            {
              authId,
            },{
              $setOnInsert:{
                authId,
                name,
                email: email.toLowerCase(),
                phone,
                authProvider:"local"
              }
            },
            {
              new:true,
              upsert:true,
              runValidators:true,
              session
            }
          )
          
          savedUser = user;
          // 3. prepare outgoing event.
          const userCreatedEvent = {
            eventId,
            eventType:"USER_PROFILE_CREATED",
            authId,
            occurredAt: new Date().toISOString(),
            data:{
              userId:user._id.toString(),
              name,
              email,
              phone
            }
          }
            // 4. Store outgoing event in Outbox.
            await Outbox.create(
            [
              {
                eventId:userCreatedEvent.eventId,
                eventType:userCreatedEvent.eventType,
                topic:KAFKA_TOPICS.USER_PROFILE_CREATED,
                payload: userCreatedEvent
              }
            ],
            {
              session,
              ordered:true
            }
          )

          //5.  Mark incoming event as processed in Inbox.
          await Inbox.create(
            [
              {
                eventId:incomingEventId,
                eventType 
              }
            ],
            {
              session,
              ordered:true
            }
          )
        }
      )

      if(duplicateEvent){
        console.log("Duplicate kafka event ignored:",incomingEventId);
        return {
          success:true,
          duplicate:true,
          message:"Event already processed"
        }
      }
      console.log("User profile created and event stored in Outbox!");
      return {
        success:true,
        duplicate:false,
        userId:savedUser._id,
        authId:savedUser.authId
      }
    }catch(err){
      console.log("User creation transaction failed",err);
      throw err;
    }finally{
      await session.endSession();
    }
}

module.exports = {
  requestCreateUser
};