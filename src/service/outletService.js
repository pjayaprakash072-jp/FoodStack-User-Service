const axios = require('axios');
const outlerService = axios.create(
    {
        baseURL:process.env.OUTLET_SERVICE_URL,
        timeout:5000
    }
);
const getOutletById = async(id)=>{
    try {
        const response = await outlerService.get(
            `/outlet/get/${id}`
        )
        return response.data.outlet
    } catch (error) {
        if(error.response?.status === 400 || error.response?.status === 404 ){
            return null;
        }
        throw error;
    }
}
const getMenuItemById = async(id, validateAvailability = false) => { 
    try {
        const response = await outlerService.get(
            `/menu-item/get/${id}`,
            {
                params:{
                    validateAvailability
                }
            }
        )
        return response.data.menuItem;
    } catch (error) {
        if(error.response?.status === 404 || error.response?.status === 409){
            return null;
        }
        throw error;
    }
}

const reserveInventory =async (orderId, outletId,items)=>{
    const response = await outlerService.post(
        '/inventory/reserve',
        {
            orderId,
            outletId,
            items
        }
    )

    return response.data;
}

const releaseInventory = async(orderId)=>{
    const response = await outlerService.post(
        '/inventory/release',
        {
            orderId
        }
    )
}
module.exports = {
    getOutletById,
    getMenuItemById,
    reserveInventory,
    releaseInventory
};