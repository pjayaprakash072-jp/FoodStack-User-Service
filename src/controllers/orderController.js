

const Order = require('../models/Order')
const User = require('../models/User')
const {
    reserveInventory,
    releaseInventory
} = require('../service/outletService');
const {publishEvent} = require('../events/eventpublisher')
const {
    prepareOrder
} = require('../service/prepareOrder')


const createOrder = async(req,res)=>{
    let order;
    let inventoryReserved = false;
    try {
        const {
            outlet:outletId,
            items:cartItems,
            addressId,
            paymentMethod
        } = req.body;

        //1. prepare order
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
                paymentMethod,
                paymentStatus:"pending",
                orderStatus:"placed",
                
            }
        )

        // 3. Reserve inventory
        const reservationItems= prepared.items.map(
            (item)=>(
                {
                    _id:item.item,
                    quantity:item.quantity
                }
            )
        )
        await reserveInventory(
            String(order._id),
            String(outletId),
            reservationItems
        )
        inventoryReserved = true;

        // 4. Persist order and update user
        const user = await User.findById(req.userId);
        if(!user){
            throw new Error("USER_NOT_FOUND");
        }
        await order.save();
        user.orders.push(order._id);
        await user.save();
        const type = "new.order";
        const data = {
            orderId:order._id,
            outletId:outletId,
            totalAmount:order.totalAmount,
            orderStatus:order.orderStatus,
            createdAt:order.createdAt
        }
        // 5. PUblish event after successfull persistence
        await publishEvent(type,data);

        res.status(201).json(
            {
                message:"Order placed successfully!",
                order
            }
        )
    } catch (error) {
        console.log("Order Creation failed: ",error);
        // 6. compensate inventory if reservation succeeded.
        if(inventoryReserved && order){
            try {
                await releaseInventory(String(order._id));
            } catch (releaseError) {
                console.error(
                    "Inventory compensation failed.",
                    releaseError
                )
            }
        }
        res.status(500).json(
            {
                message:"Internal server Error, Failed to create Order",
                error:error.message
            }
        )
    }
}

const getAllOrdersByUser = async(req,res)=>{
    try {
        const orders = await Order.find(
            {
                user:req.userId
            }
        ).sort(
            {
                createdAt :-1
            }
        )
        if(!orders){
            return res.status(400).json(
                {
                    message:"No orders found with this user"
                }
            )
        }
        res.status(200).json(
            {
                message:"orders retrieved successfuly",
                orders
            }
        )
    } catch (error) {
        console.log("Error",error);
        res.status(500).json(
            {
                message:"Internal server error, Failed to get all orders",
                error:error.message
            }
        )
    }
}
const getAllOrderByVendor = async (req,res)=>{
    try {
        const {vendor:vendorId} = req.query;
        console.log(vendorId);
        const orders = await Order.find({vendor:vendorId}).populate("user","name phone");
        if(!orders){
            return res.status(400).json(
                {
                    message:" Orders not found."
                }
            )
        }
        res.status(200).json(
            {
                message:"orders retrieved successfully!",
                orders
            }
        )
    } catch (error) {
        console.log(error)
    }
}

const getOneOrder = async(req,res)=>{
    try {
        const orderId = req.params.orderId;
        const order = await Order.findOne(
            {
                user:req.userId,
                _id:orderId
            }
        )
        if(!order){
            return res.status(400).json(
                {
                    message:"No orders found with this user"
                }
            )
        }
        res.status(200).json(
            {
                message:"orders retrieved successfuly",
                order
            }
        )
    } catch (error) {
        console.log("Error",error);
        res.status(500).json(
            {
                message:"Internal server error, Failed to get all orders",
                error:error.message
            }
        )
    }
}

const getOrdersByOutlet = async (req,res)=>{
    try {
        const outletId = req.query.outletId;
        console.log(outletId)
        const orders = await Order.find({outlet:outletId})
        if(!orders){
            return res.status(400).json(
                {
                    message:"Orders not found."
                }
            )
        }
        res.status(200).json(
            {
                messsage:"Orders retrieved succcessfully for the outlet.",
                orders
            }
        )
        
    } catch (error) {
        console.log("Error, while getting the orders by outlet",error);
        res.status(500).json(
            {
                message:"Internal server error, Failed to getOrdersByOutlet",
                error:error.message
            }
        )
    }
}
const updateOrder = async(req,res)=>{
    try {
        const orderId = req.query.orderId;
        const {paymentStatus,orderStatus} = req.body;
        if(!paymentStatus && !orderStatus) {
            return res.status(400).json(
                {
                    message:"Missing orderStatus Or PaymentStatus"
                }
            )
        }
        const order = await Order.findById(orderId);
        if(!order){
            return res.status(400).json(
                {
                    message:"Order not found"
                }
            )
        }
        if(orderStatus){
            order.orderStatus = orderStatus;
        }
        if(paymentStatus){
            order.paymentStatus = paymentStatus;
        }
        const type = "order.status.updated";
        const data = {
            orderId:order._id,
            orderStatus:order.orderStatus,
            // paymentStatus:order.paymentStatus
        }
        await publishEvent(type,data);
        await order.save();
        res.status(200).json(
            {
                message:"Order Updated Successfully!",
                order
            }
        )
        
    } catch (error) {
        console.log("Error, Failed to update Order status",error);
        res.status(500).json(
            {
                message:"Internal server error, Failed to update Order Status",
            }
        )
    }
}

module.exports ={
    createOrder,
    getAllOrdersByUser,
    getOneOrder,
    getAllOrderByVendor,
    getOrdersByOutlet,
    updateOrder
}