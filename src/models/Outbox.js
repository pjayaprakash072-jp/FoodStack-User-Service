const mongoose = require('mongoose');

const outboxSchema = new mongoose.Schema(
  {
    eventId:{
      type:String,
      required:true,
      unique:true
    },
    eventType:{
      type:String,
      required:true 
    },
    topic:{
      type:String,
      required:true 
    },
    payload:{
      type:mongoose.Schema.Types.Mixed,
      required:true 
    },
    status:{
      type:String,
      enum:["PENDING","PROCESSING","PUBLISHED"],
      defaule:"PENDING"
    },
    attempts:{
      type:Number,
      default:0
    },
    nextAttempt:{
      type:Date,
      defaule:Date.now
    },
    lockedUntil:{
      type:Date,
      defaule:null 
    },
    latestError:{
      type:String,
      default:null 
    },
    publishedAt:{
      type:Date,
      default:null
    }
  },
  {
    timestamps:true
  }
)

outboxSchema.index(
  {
    status:1,
    nextAttempt:1
  }
)

module.exports = mongoose.model("outbox",outboxSchema)