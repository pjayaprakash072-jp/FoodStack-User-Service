
const Order = require('../models/Order');

const {
    releaseInventory
} = require('../service/outletService');

const processExpiredOrders = async () => {

    while (true) {

        // Atomically claim one expired order
        const order = await Order.findOneAndUpdate(
            {
                paymentMethod: 'UPI',
                paymentStatus: 'pending',
                reservationStatus: 'reserved',
                reservationExpiresAt: {
                    $lte: new Date()
                }
            },
            {
                $set: {
                    reservationStatus: 'releasing'
                }
            },
            {
                returnDocument:true,
                sort: {
                    reservationExpiresAt: 1
                }
            }
        );

        if (!order) {
            break;
        }

        try {

            // Release inventory
            await releaseInventory(String(order._id));

            // Mark order expired
            await Order.updateOne(
                {
                    _id: order._id,
                    paymentStatus: 'pending',
                    reservationStatus: 'releasing'
                },
                {
                    $set: {
                        reservationStatus: 'released',
                        paymentStatus: 'failed',
                        orderStatus: 'cancelled'
                    }
                }
            );

            console.log(
                `Inventory released for order ${order._id}`
            );

        } catch (error) {

            console.error(
                `Failed to release inventory for ${order._id}`,
                error
            );

            // Make it eligible for retry.
            await Order.updateOne(
                {
                    _id: order._id,
                    reservationStatus: 'releasing'
                },
                {
                    $set: {
                        reservationStatus: 'reserved'
                    }
                }
            ).catch(console.error);

        }
    }
};

const startInventoryExpirationWorker = () => {

    console.log('Inventory expiration worker started');

    // Process immediately on startup
    processExpiredOrders().catch(console.error);

    // Process every minute
    setInterval(() => {
        processExpiredOrders().catch(console.error);
    }, 60 * 1000);
};

module.exports = {
    startInventoryExpirationWorker
};
