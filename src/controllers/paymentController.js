
const Order = require('../models/Order')
const User = require('../models/User')
const createRazorpayOrder = require('../utils/razorpay/createRazorpayOrder')
const verifyRazorpayPayment = require('../utils/razorpay/verifyRazorpayPayment')
const {
    reserveInventory,
    releaseInventory
} = require('../service/outletService');
const {publishEvent} = require('../events/eventpublisher')
const {
    prepareOrder 
} = require('../service/prepareOrder')
const createPayment = async(req,res)=>{


    let order;
    let inventoryReserved = false;
    try {
        const {
            outlet:outletId,
            items:cartItems,
            addressId
        } = req.body;
        // 1. prepare order
        const prepared = await prepareOrder(
            {
                userId:req.userId,
                outletId,
                cartItems,
                addressId
            }
        )

        order = new Order(
            {
                user:req.userId,
                outlet:outletId,
                vendor:prepared.outlet.vendor?._id,
                items:prepared.items ,
                deliveryAddress: prepared.deliveryAddress,
                subTotal:prepared.subTotal,
                deliveryFee: prepared.deliveryFee,
                totalAmount:prepared.totalAmount,
                paymentMethod:"UPI",
                paymentStatus:"pending",
                orderStatus:"placed",
                reservationStatus:'reserved',
                reservationExpiresAt: new Date(
                    Date.now() + 5*60*1000
                )
            }
        );
        // Save order first
        await order.save();

        //4. Reserve inventory
        const reservationItems = prepared.items.map( item => (
            {
                _id:item.item,
                quantity:item.quantity
            }
        ))
        await reserveInventory(
            String(order._id),
            String(outletId),
            reservationItems
        )
        inventoryReserved = true;

        // Create Razorpay order.
        const razorpayOrder = await createRazorpayOrder( prepared.totalAmount);

        order.razorpayOrderId = razorpayOrder.id;
        await order.save();
        await User.updateOne(
            {
                _id:req.userId
            },
            {
                $addToSet: {
                    orders:order._id
                }
            }
        )
        res.status(201).json(
            {
                message:"Razorpay Order Created",
                orderId: order._id,
                razorpayOrder,
                amount: prepared.totalAmount,
                currency: razorpayOrder.currency,
                expiresAt: order.reservationExpiresAt
            }
        )

    } catch (error) {
        console.log("Create pyment Error: ",error);
        if(order){
            if(inventoryReserved){
                try {
                    await releaseInventory(String(order._id));
                    order.reservationStatus = 'released';
                } catch (releaseError) {
                    console.error(
                        'Inventory release failed:',
                        releaseError
                    )
                    order.reservationStatus = 'releasing'
                }
            }
            order.paymentStatus = "failed";
            order.orderStatus = "cancelled";
            await order.save().catch(console.error);
        }
        res.status(500).json(
            {
                message:"Internal server error, Failed to create RazorpayOrder",
                error:error.message
            }
        )
    }
}
const verifyPayment = async(req,res)=>{
    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;
        // 1. Validate payment details
        if(!razorpay_order_id || !razorpay_payment_id || !razorpay_signature){
            return res.status(400).json(
                {
                    message:"Payment details are missing."
                }
            )
        }
        // 2. find existing order.
        const order = await Order.findOne(
            {
                razorpayOrderId: razorpay_order_id,
                user:req.userId
            }
        )
        if(!order){
            return res.status(400).json(
                {
                    message: 'Order not found!'
                }
            )
        }
        // 3. Verify signature.
        const isPaymentValid = verifyRazorpayPayment({razorpay_order_id,razorpay_payment_id,razorpay_signature});
        if(!isPaymentValid){
            return res.status(400).json(
                {
                    message:"Invalid payment Signature."
                }
            )
        }
        // 4. Check whether already paid
        if(order.paymentStatus === 'paid'){
            return res.status(200).json(
                {
                    message:"Payment already varified",
                    order
                }
            )
        }
        // 5. Atomically clain payment confirmation.
        const updateOrder = await Order.findOneAndUpdate(
            {
                _id:order._id,
                paymentStatus:'pending',
                reservationStatus:"reserved",
                reservationExpiresAt:{
                    $gt:new Date()
                }
            },
            {
                $set:{
                    paymentStatus:'paid',
                    razorpayPaymentId: razorpay_payment_id
                }
            },
            {
                returnDocument:true
            }
        )
        if(!updateOrder){
            const latestOrder = await Order.findById(order._id);
            return res.status(400).json(
                {
                    message:"Payment window expired or reservation is no longer active.",
                    paymentStatus: latestOrder?.paymentStatus,
                    reservationStatus: latestOrder?.reservationStatus
                }
            )
        }
        const type = "new.order";
        const data = {
            orderId: updateOrder._id,
            outletId: updateOrder.outletId,
            totalAmount: updateOrder.totalAmount,
            orderStatus: updateOrder.orderStatus,
            createdAt: updateOrder.createdAt
        }
        await publishEvent(type,data);
        res.status(200).json(
            {
                message:"Order placed successfully!",
                order: updateOrder,
                razorpayOrderId:razorpay_order_id,
                razorpayPaymentId:razorpay_payment_id,
                paymentStatus:"paid"
            }
        )
    } catch (error) {
        console.log("Payment Verificatoin Error: ",error);
        res.status(500).json(
            {
                message:"Internal server error, Failed to verify payment",
                error:error.message
            }
        )
    }
}
module.exports ={
    createPayment,
    verifyPayment
}