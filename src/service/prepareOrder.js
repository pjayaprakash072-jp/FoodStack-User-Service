const Address = require("../models/Address")
const {
    getOutletById,
    getMenuItemById,
} = require('../service/outletService');

const prepareOrder = async({
  userId,
  outletId,
  cartItems,
  addressId
}) =>{
  //1. validate cart
  if(!Array.isArray(cartItems) || !cartItems.length){
    throw new Error("Cart is empty!")
  }

  // 2. Validate outlet
  const outlet = await getOutletById(outletId);
  if(!outlet){
    throw new Error("Outlet not found");
  }

  // 3. Validate that itmes belogn to outlet
  
  const outletMenuItemIds = new Set(
    (
      outlet.menuItems || []
    ).map(
      item => String( typeof item === "object" && item != null ? item._id : item )
    )
  )

  const requestedIds = cartItems.map(
    item => String(item._id || "")
  )

  if(requestedIds.some(
    id => !id || !outletMenuItemIds.has(id)
  )){
    throw new Error(
      "One or more items do not belong to this outlet"
    )
  }

  // 4. validate address ownerhip
  const address = await Address.findOne(
    {
      _id:addressId,
      user:userId
    }
  )
  if(!address){
    throw new Error("Invalid delivery address")
  }
  deliveryAddress = [
          address.label,
          address.fullName,
          address.phone,
          address.addressLine1,
          address.addressLine2,
          address.city,
          address.state,
          address.pincode
      ].filter(Boolean).join(", ");
  // 5. Fetch and validate menu items
  const items = [];
  for(const x of cartItems){
      const id = x._id;
      
      const item = await getMenuItemById(id,true);
      if(!item){
              throw new Error("One of the cart item no longer Exists")
      }
      const quantity = Number(x.quantity);
      if(!Number.isSafeInteger(quantity) || quantity <=0){
        throw new Error("Invalid item quantity.")
      }
        
      items.push(
          {
              item:item._id,
              name:item.name,
              image:item.image?.url ?  item.image.url :null,
              price:item.price,
              quantity
          }
      )
  }
  // 6. Calculate amounts
  const subTotal = items.reduce(
    (sum, item)=> sum + item.price *item.quantity,
    0
  )
  const deliveryFee = subTotal >0 ? 40: 0;
  const totalAmount = subTotal + deliveryFee;

  // return prepared Data
  return{
    outlet,
    items,
    deliveryAddress,
    subTotal,
    deliveryFee,
    totalAmount
  }
}

module.exports = {
  prepareOrder
}